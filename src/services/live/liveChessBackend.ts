import {
  RoomClientError,
  type AgentGameBridge,
  type ArchiveHistoryPage,
  type JsonValue,
  type RoomConnectionStatus,
  type RoomPlayer,
  type RoomSnapshot,
} from '@randseed/game-sdk';
import { isLiveBackendMode } from '../../config/backendMode';
import type { ChessActionPayload, MatchHistoryRecord } from '../../shared/types';
import type {
  ChessBackendCallbacks,
  ChessBackendState,
  CreateChallengeInput,
  IChessBackendClient,
  OpenBotTableInput,
} from '../contracts/chessBackendContract';
import { hydrateHistoryRecordFromReplay, mapArchiveHistoryToRecords } from './liveArchiveMapper';
import { LiveCloudProgressSyncer } from './liveCloudProgress';
import {
  projectRoomPlayersToOnlineSummaries,
  projectRoomSnapshotToTable,
} from './liveRoomProjector';
import {
  applyRosterProfileUpdate,
  buildRoomStatusPatch,
  buildSessionResetPatch,
  createInitialLiveBackendState,
  formatArchiveHistoryError,
  getSavedLiveDisplayName,
  mergeHydratedHistory,
  playTableMoveSound,
  saveLiveDisplayName,
  serializeActionForBridge,
  tableSnapshotToHistoryRecord,
} from './liveSessionHelpers';
import { executeGuardedRoomAction, executeReadyForNextMatch } from './liveRoomActionExecutor';
import {
  RandseedRoomSessionAdapter,
  type AuthoritativeWireState,
  type RandseedRoomClientFactory,
} from './randseedRoomAdapter';
import {
  createChessAgentBridge,
  disposeRandseedRuntime,
  initRandseedRuntime,
  inspectRandseedPlatform,
  queryRandseedArchiveHistory,
  queryRandseedArchiveReplay,
  signalRandseedGameReady,
} from './randseedSdkRuntime';
import { RoomEpochGate, shouldRetryRoomConnectOnce } from './roomLifecycleGuard';

export type ArchiveHistoryLoader = (limit: number, offset: number) => Promise<ArchiveHistoryPage | null>;

/** Production Live Real-Time Backend Client (`VITE_BACKEND_MODE=live`, `@randseed/game-sdk@0.18.0`). */
export class LiveChessBackendClient implements IChessBackendClient {
  private callbacks: ChessBackendCallbacks;
  private state: ChessBackendState;
  private disposed = false;
  private agentBridge: AgentGameBridge | null = null;
  private roomAdapter: RandseedRoomSessionAdapter | null = null;
  private roomPlayers: RoomPlayer[] = [];
  private lastOpenedMatchId: string | null = null;
  private insideBridgeDispatch = false;
  private cloudSyncer = new LiveCloudProgressSyncer();
  private epochGate = new RoomEpochGate();
  private historyRequestSeq = 0;
  private roomClientFactory?: RandseedRoomClientFactory;
  private archiveHistoryLoader?: ArchiveHistoryLoader;

  constructor(
    callbacks: ChessBackendCallbacks,
    options?: { roomClientFactory?: RandseedRoomClientFactory; archiveHistoryLoader?: ArchiveHistoryLoader }
  ) {
    if (!options?.roomClientFactory && !options?.archiveHistoryLoader && !isLiveBackendMode()) {
      throw new Error('LiveChessBackendClient cannot be instantiated in mock mode.');
    }
    this.callbacks = callbacks;
    this.roomClientFactory = options?.roomClientFactory;
    this.archiveHistoryLoader = options?.archiveHistoryLoader;
    this.state = createInitialLiveBackendState(inspectRandseedPlatform());
  }

  getState(): ChessBackendState { return this.state; }
  getRoomEpoch(): number { return this.epochGate.currentEpoch; }

  start(): void {
    this.disposed = false;
    initRandseedRuntime({
      onConnected: () => {
        if (this.disposed) return;
        this.patchState({ shellStatus: inspectRandseedPlatform() });
        void this.cloudSyncer.hydrate(
          () => !this.disposed && !this.state.activeTable,
          ({ profile, leaderboard }) => {
            this.patchState({
              ...(profile ? { playerId: profile.playerId, profile } : {}),
              ...(leaderboard.length > 0 && this.state.leaderboard.length === 0 ? { leaderboard } : {}),
            });
          }
        );
      },
      onUnavailable: () => {
        if (this.disposed) return;
        this.patchState({ shellStatus: inspectRandseedPlatform() });
      },
    });

    this.agentBridge = createChessAgentBridge({
      getTable: () => this.state.activeTable,
      getPlayerId: () => this.state.playerId,
      dispatchAction: (action) =>
        this.state.activeTable ? this.dispatchTableActionDirect(this.state.activeTable.tableId, action) : false,
      onError: (err) => {
        if (!this.disposed) {
          this.callbacks.onNotice?.(err instanceof Error ? err.message : 'Agent bridge session interrupted.');
        }
      },
    });
    this.agentBridge?.start();

    if (typeof window !== 'undefined' && !this.roomClientFactory) {
      const prewarmEpoch = this.epochGate.nextEpoch();
      const prewarmAdapter = this.createAdapter(prewarmEpoch);
      this.roomAdapter = prewarmAdapter;
      if (prewarmAdapter.available) {
        void prewarmAdapter.warm().catch(() => {});
        this.requestHistory(20);
      }
      window.requestAnimationFrame(() => {
        if (!this.disposed) signalRandseedGameReady();
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.epochGate.markClosed(this.epochGate.currentEpoch);
    this.epochGate.nextEpoch();
    this.agentBridge?.stop();
    this.agentBridge = null;
    this.roomAdapter?.disconnect();
    this.roomAdapter = null;
    this.roomPlayers = [];
    this.cloudSyncer.reset();
    disposeRandseedRuntime();
  }

  updateDisplayName(displayName: string): void {
    const trimmed = displayName.trim().slice(0, 24);
    if (!trimmed) return;
    saveLiveDisplayName(trimmed);
    if (this.state.profile) {
      this.patchState({
        profile: { ...this.state.profile, displayName: getSavedLiveDisplayName() ?? trimmed },
      });
    }
  }

  createChallenge(opts: CreateChallengeInput): void {
    this.connectRoom({ mode: 'pvp', timeControlId: opts.timeControlId, sidePreference: opts.sidePreference, rated: opts.rated });
  }

  cancelChallenge(_challengeId: string): void { this.leaveCurrentRoom(); }
  declineChallenge(_challengeId: string): void { /* Matchmaking owned by RandSeed Room allocator */ }
  acceptChallenge(_challengeId: string): void { this.connectRoom({ mode: 'pvp' }); }

  openBotTable(opts: OpenBotTableInput): void {
    this.connectRoom({
      mode: 'bot',
      botLevel: opts.botLevel,
      timeControlId: opts.timeControlId,
      sidePreference: opts.sidePreference,
      rated: opts.rated,
    });
  }

  setTableSpectators(_tableId: string, _allowSpectators: boolean): void { /* Enforced by Room Host */ }
  joinTable(_tableId: string): void { this.connectRoom({ mode: 'pvp' }); }
  leaveTable(_tableId: string): void { this.leaveCurrentRoom(); }

  sendTableAction(tableId: string, action: ChessActionPayload): boolean {
    if (this.agentBridge && !this.insideBridgeDispatch && action.type !== 'rematch') {
      this.insideBridgeDispatch = true;
      try {
        return this.agentBridge.performHumanAction(serializeActionForBridge(action)).accepted;
      } finally {
        this.insideBridgeDispatch = false;
      }
    }
    return this.dispatchTableActionDirect(tableId, action);
  }

  requestLeaderboard(sortBy: 'elo' | 'seasonScore'): void {
    if (this.state.leaderboard.length > 1) {
      const sorted = [...this.state.leaderboard].sort((a, b) =>
        sortBy === 'seasonScore' ? b.seasonScore - a.seasonScore : b.elo - a.elo
      );
      this.patchState({ leaderboard: sorted });
    }
    const epoch = this.epochGate.currentEpoch;
    const adapter = this.roomAdapter;
    if (
      adapter?.isReadyForInput &&
      this.epochGate.canAcceptInput(epoch, this.state.actionPending)
    ) {
      void adapter.sendAction({ type: 'request_leaderboard', sortBy }).catch(() => {});
    }
  }

  requestHistory(limit = 40, offset = 0): void {
    if (!this.archiveHistoryLoader && !this.state.shellStatus.gameId) return;
    const reqSeq = ++this.historyRequestSeq;
    this.patchState({ historyStatus: 'loading', historyError: null });
    const loader = this.archiveHistoryLoader ?? queryRandseedArchiveHistory;
    void loader(limit, offset)
      .then((page) => {
        if (this.disposed || reqSeq !== this.historyRequestSeq) return;
        if (!page) {
          this.patchState({ historyStatus: 'ready', historyError: null });
          return;
        }
        const mapped = mapArchiveHistoryToRecords(page.items, this.state.playerId);
        this.patchState({
          history: mergeHydratedHistory(this.state.history, mapped),
          historyStatus: 'ready',
          historyError: null,
        });
      })
      .catch((err: unknown) => {
        if (this.disposed || reqSeq !== this.historyRequestSeq) return;
        const msg = formatArchiveHistoryError(err);
        this.patchState({ historyStatus: 'error', historyError: msg });
        this.callbacks.onNotice?.(msg);
      });
  }

  async loadMatchReplay(matchId: string): Promise<MatchHistoryRecord | null> {
    const existing = this.state.history.find((h) => h.tableId === matchId) ?? null;
    if ((existing && existing.moves.length > 0) || !this.state.shellStatus.gameId) return existing;
    try {
      const replay = await queryRandseedArchiveReplay(matchId);
      if (this.disposed || !replay || !existing) return existing;
      const hydrated = hydrateHistoryRecordFromReplay(existing, replay);
      this.patchState({
        history: mergeHydratedHistory(this.state.history, [hydrated]),
      });
      return hydrated;
    } catch {
      this.callbacks.onNotice?.('Unable to load match replay from RandSeed Archive.');
      return existing;
    }
  }

  private dispatchTableActionDirect(tableId: string, action: ChessActionPayload): boolean {
    const epoch = this.epochGate.currentEpoch;
    const adapter = this.roomAdapter;
    const tableBefore = this.state.activeTable;
    if (
      !adapter ||
      !adapter.isReadyForInput ||
      !this.epochGate.canAcceptInput(epoch, this.state.actionPending) ||
      this.state.roomTransitioning ||
      !tableBefore ||
      tableBefore.tableId !== tableId
    ) {
      return false;
    }

    const actionCtx = {
      adapter,
      isStale: () =>
        this.disposed || !this.epochGate.isCurrentEpoch(epoch) || this.roomAdapter !== adapter,
      getState: () => this.state,
      patchState: (partial: Partial<ChessBackendState>) => this.patchState(partial),
      onNotice: this.callbacks.onNotice,
      onDrawDeclined: this.callbacks.onDrawDeclined,
    };

    if (action.type === 'rematch') {
      void executeReadyForNextMatch(actionCtx);
      return true;
    }

    void executeGuardedRoomAction(actionCtx, tableBefore, action);
    return true;
  }

  private createAdapter(
    epoch: number,
    matchOptions?: Record<string, JsonValue>
  ): RandseedRoomSessionAdapter {
    return new RandseedRoomSessionAdapter(
      {
        onStatusChange: (status: RoomConnectionStatus) => {
          if (this.disposed || !this.epochGate.onStatusChange(epoch, status)) return;
          const { resetRoster, patch } = buildRoomStatusPatch(
            this.state,
            status as string,
            this.epochGate.isAwaitingFreshSnapshot
          );
          if (resetRoster) this.roomPlayers = [];
          this.patchState(patch);
          if (status === 'connected') {
            const roster = this.roomAdapter?.getPlayers() ?? [];
            if (roster.length > 0 && this.roomPlayers.length === 0) {
              this.roomPlayers = roster;
              this.syncRoomRosterToState(roster);
            }
          }
        },
        onPlayersChanged: (players: RoomPlayer[]) => {
          if (this.disposed || !this.epochGate.isCurrentEpoch(epoch) || this.epochGate.isTerminal) {
            return;
          }
          this.roomPlayers = players;
          this.syncRoomRosterToState(players);
        },
        onValidatedState: (wireState, snapshot) => {
          if (this.disposed) return;
          const isTerminalFrame = wireState.status !== 'active';
          if (
            !this.epochGate.acceptSnapshot(epoch) &&
            !this.epochGate.canRenderTerminalSnapshot(epoch, isTerminalFrame)
          ) {
            return;
          }
          this.handleAuthoritativeSnapshot(wireState, snapshot);
        },
        onPendingChange: (pendingActionId) => {
          if (this.disposed || !this.epochGate.isCurrentEpoch(epoch)) return;
          this.patchState({
            actionPending: pendingActionId !== null,
            pendingActionId,
          });
        },
        onError: (err) => {
          if (this.disposed || !this.epochGate.isCurrentEpoch(epoch)) return;
          this.epochGate.onStatusChange(epoch, 'error');
          this.roomPlayers = [];
          this.patchState(
            buildSessionResetPatch(this.state, {
              connectionError: err.message,
              roomTransitioning: false,
            })
          );
          this.callbacks.onNotice?.(err.message);
        },
      },
      matchOptions,
      this.roomClientFactory
    );
  }

  private syncRoomRosterToState(players: RoomPlayer[]): void {
    const onlinePlayers = projectRoomPlayersToOnlineSummaries(
      players,
      this.state.activeTable,
      this.roomAdapter?.currentState?.seatStats
    );
    const selfId = this.roomAdapter?.allocation?.playerId || this.state.playerId;
    const myRoster = selfId ? players.find((p) => p.playerId === selfId) : undefined;
    this.patchState({
      ...(selfId ? { playerId: selfId } : {}),
      profile: applyRosterProfileUpdate(this.state.profile, myRoster),
      lobby: { ...this.state.lobby, onlineCount: onlinePlayers.length, onlinePlayers },
    });
  }

  private connectRoom(matchOptions: Record<string, JsonValue>, attempt = 0): void {
    if (attempt === 0 && this.state.roomTransitioning) return;

    this.epochGate.markClosed(this.epochGate.currentEpoch);
    this.roomAdapter?.disconnect();
    this.roomPlayers = [];

    const epoch = this.epochGate.nextEpoch();
    const adapter = this.createAdapter(epoch, matchOptions);
    this.roomAdapter = adapter;

    if (!adapter.available) {
      this.callbacks.onNotice?.(
        'Open inside RandSeed Sandbox / Player Shell to allocate a live Room.'
      );
      return;
    }

    this.lastOpenedMatchId = null;
    this.patchState(
      buildSessionResetPatch(this.state, { roomTransitioning: true, connectionError: null })
    );

    void adapter.connect().catch((err: unknown) => {
      if (this.disposed || !this.epochGate.isCurrentEpoch(epoch)) return;
      if (shouldRetryRoomConnectOnce(err, attempt)) {
        this.connectRoom(matchOptions, attempt + 1);
        return;
      }
      this.epochGate.onStatusChange(epoch, 'error');
      this.roomPlayers = [];
      const msg =
        err instanceof RoomClientError
          ? err.message
          : 'Unable to connect to RandSeed Room host.';
      this.patchState(
        buildSessionResetPatch(this.state, { roomTransitioning: false, connectionError: msg })
      );
      this.callbacks.onNotice?.(msg);
    });
  }

  private leaveCurrentRoom(): void {
    this.epochGate.markClosed(this.epochGate.currentEpoch);
    this.epochGate.nextEpoch();
    this.lastOpenedMatchId = null;
    this.roomPlayers = [];
    this.roomAdapter?.disconnect();
    this.roomAdapter = null;
    this.patchState(
      buildSessionResetPatch(this.state, {
        actionPending: false,
        pendingActionId: null,
        roomTransitioning: false,
        roomSdkStatus: 'idle',
      })
    );
  }

  private handleAuthoritativeSnapshot(
    wireState: AuthoritativeWireState,
    snapshot: RoomSnapshot
  ): void {
    const alloc = this.roomAdapter?.allocation;
    const assignedPlayerId = alloc?.playerId ?? this.state.playerId;
    const assignedRoomId = alloc?.roomId ?? snapshot.matchId;
    const hasSnapshotPlayers = Array.isArray(snapshot.players);
    const effectivePlayers = hasSnapshotPlayers ? snapshot.players! : this.roomPlayers;
    if (hasSnapshotPlayers && !this.epochGate.isTerminal) this.roomPlayers = snapshot.players!;

    const { table, role, profile, leaderboard } = projectRoomSnapshotToTable(
      wireState, snapshot, assignedRoomId, assignedPlayerId, effectivePlayers
    );
    const prevTable = this.state.activeTable;
    playTableMoveSound(prevTable, table);

    const isNewMatch = this.lastOpenedMatchId !== table.tableId;
    this.lastOpenedMatchId = table.tableId;
    const justFinished = prevTable?.status === 'active' && table.status !== 'active';
    const onlinePlayers = projectRoomPlayersToOnlineSummaries(effectivePlayers, table, wireState.seatStats);
    const nextOnlineCount = this.epochGate.isTerminal
      ? null
      : hasSnapshotPlayers
        ? onlinePlayers.length
        : this.state.lobby.onlineCount;
    const nextLeaderboard = leaderboard ?? this.state.leaderboard;
    const nextHistory =
      justFinished || (table.status !== 'active' && table.ratingSettlement)
        ? mergeHydratedHistory(this.state.history, [tableSnapshotToHistoryRecord(table)])
        : this.state.history;

    this.patchState({
      playerId: assignedPlayerId,
      connected: !this.epochGate.isTerminal && this.epochGate.currentStatus === 'connected',
      connectionError: null,
      activeTable: table,
      activeRole: role,
      roomTransitioning: false,
      history: nextHistory,
      lobby: {
        ...this.state.lobby,
        onlineCount: nextOnlineCount,
        onlinePlayers: nextOnlineCount === null ? [] : onlinePlayers,
      },
      ...(profile ? { profile } : {}),
      ...(leaderboard !== null ? { leaderboard } : {}),
    });

    if (profile) this.cloudSyncer.sync(() => !this.disposed, profile, nextLeaderboard);
    if (justFinished) this.requestHistory(20);
    this.agentBridge?.invalidateObservation();
    signalRandseedGameReady();
    if (isNewMatch) this.callbacks.onTableOpened?.(role);
  }

  private patchState(partial: Partial<ChessBackendState>): void {
    this.state = { ...this.state, ...partial };
    this.callbacks.onStateChange(this.state);
  }
}
