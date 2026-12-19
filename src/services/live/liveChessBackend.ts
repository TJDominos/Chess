import {
  RoomClientError,
  type AgentGameBridge,
  type JsonValue,
  type RoomConnectionStatus,
  type RoomPlayer,
  type RoomSnapshot,
} from '@randseed/game-sdk';
import { isLiveBackendMode } from '../../config/backendMode';
import type {
  ChessActionPayload,
  MatchHistoryRecord,
  RoomTableSnapshot,
} from '../../shared/types';
import {
  type ChessBackendCallbacks,
  type ChessBackendState,
  type CreateChallengeInput,
  type IChessBackendClient,
  type OpenBotTableInput,
} from '../contracts/chessBackendContract';
import {
  hydrateHistoryRecordFromReplay,
  mapArchiveHistoryToRecords,
} from './liveArchiveMapper';
import {
  projectRoomPlayersToOnlineSummaries,
  projectRoomSnapshotToTable,
} from './liveRoomProjector';
import {
  appendRecordedMoveFrame,
  createInitialLiveBackendState,
  formatActionRejectionNotice,
  getSavedLiveDisplayName,
  mergeHydratedHistory,
  playTableMoveSound,
  saveLiveDisplayName,
  serializeActionForBridge,
} from './liveSessionHelpers';
import {
  RandseedRoomSessionAdapter,
  type AuthoritativeWireState,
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

/**
 * Production Live Real-Time Backend Client (`VITE_BACKEND_MODE=live`).
 *
 * Strictly compliant with `@randseed/game-sdk@0.16.6` + `@randseed/server-sdk`:
 * - ZERO custom `/ws` WebSockets, ZERO raw `/state` polling, ZERO mock fallback.
 * - Single authoritative `RoomClient` snapshot stream drives both rendering and `sendAction()`.
 * - Confirms mutations strictly via authoritative `RoomActionReceipt` (`applied`/`rejected`/`unresolved`).
 * - Defers `RuntimeClient.markReady()` until the first playable screen can accept input.
 * - Routes human gameplay actions through `AgentGameBridge.performHumanAction` when Follow is active.
 */
export class LiveChessBackendClient implements IChessBackendClient {
  private callbacks: ChessBackendCallbacks;
  private state: ChessBackendState;
  private disposed = false;
  private agentBridge: AgentGameBridge | null = null;
  private roomAdapter: RandseedRoomSessionAdapter | null = null;
  private roomPlayers: RoomPlayer[] = [];
  private lastOpenedMatchId: string | null = null;
  private insideBridgeDispatch = false;

  constructor(callbacks: ChessBackendCallbacks) {
    if (!isLiveBackendMode()) {
      throw new Error('LiveChessBackendClient cannot be instantiated in mock mode.');
    }
    this.callbacks = callbacks;
    this.state = createInitialLiveBackendState(inspectRandseedPlatform());
  }

  getState(): ChessBackendState {
    return this.state;
  }

  start(): void {
    this.disposed = false;

    initRandseedRuntime({
      onConnected: () => {
        if (this.disposed) return;
        this.patchState({
          shellStatus: inspectRandseedPlatform(),
        });
      },
    });

    this.agentBridge = createChessAgentBridge({
      getTable: () => this.state.activeTable,
      getPlayerId: () => this.state.playerId,
      dispatchAction: (action) => {
        const tbl = this.state.activeTable;
        if (!tbl) return false;
        return this.dispatchTableActionDirect(tbl.tableId, action);
      },
      onError: (err) => {
        if (this.disposed) return;
        const msg = err instanceof Error ? err.message : 'Agent bridge session interrupted.';
        this.callbacks.onNotice?.(msg);
      },
    });
    this.agentBridge?.start();

    const prewarmAdapter = this.createAdapter();
    this.roomAdapter = prewarmAdapter;

    if (prewarmAdapter.available) {
      void prewarmAdapter.warm().catch(() => {
        // Pre-warm is best-effort; RoomClient.connect() handles room allocation.
      });
      this.requestHistory(20);
    }

    // Signal playable readiness on the next animation frame once the initial lobby UI is interactive.
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        if (!this.disposed) {
          signalRandseedGameReady();
        }
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.agentBridge?.stop();
    this.agentBridge = null;
    this.roomAdapter?.disconnect();
    this.roomAdapter = null;
    this.roomPlayers = [];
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
    this.connectRoom({
      mode: 'pvp',
      timeControlId: opts.timeControlId,
      sidePreference: opts.sidePreference,
      rated: opts.rated,
    });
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

  requestLeaderboard(_sortBy: 'elo' | 'seasonScore'): void { /* Computed server-side via Result Units v1 */ }

  requestHistory(limit = 40): void {
    if (!this.state.shellStatus.gameId) return;
    void queryRandseedArchiveHistory(limit)
      .then((page) => {
        if (this.disposed || !page) return;
        const mapped = mapArchiveHistoryToRecords(page.items, this.state.playerId);
        this.patchState({ history: mergeHydratedHistory(this.state.history, mapped) });
      })
      .catch(() => {
        // Ignore archive fetch error outside authenticated RandSeed host
      });
  }

  async loadMatchReplay(matchId: string): Promise<MatchHistoryRecord | null> {
    const existing = this.state.history.find((h) => h.tableId === matchId) ?? null;
    if (existing && existing.moves.length > 0) {
      return existing;
    }
    if (!this.state.shellStatus.gameId) {
      return existing;
    }
    try {
      const replay = await queryRandseedArchiveReplay(matchId);
      if (this.disposed || !replay || !existing) {
        return existing;
      }
      const hydrated = hydrateHistoryRecordFromReplay(existing, replay);
      const nextHistory = this.state.history.map((item) =>
        item.tableId === matchId ? hydrated : item
      );
      this.patchState({ history: nextHistory });
      return hydrated;
    } catch {
      this.callbacks.onNotice?.('Unable to load match replay from RandSeed Archive.');
      return existing;
    }
  }

  private dispatchTableActionDirect(tableId: string, action: ChessActionPayload): boolean {
    const adapter = this.roomAdapter;
    const tableBefore = this.state.activeTable;
    if (
      !adapter ||
      !adapter.isReadyForInput ||
      !this.state.connected ||
      this.state.actionPending ||
      this.state.roomTransitioning ||
      !tableBefore ||
      tableBefore.tableId !== tableId
    ) {
      return false;
    }

    if (action.type === 'rematch') {
      void this.handleReadyForNextMatch(adapter);
      return true;
    }

    void this.submitGuardedRoomAction(adapter, tableBefore, action);
    return true;
  }

  private createAdapter(matchOptions?: Record<string, JsonValue>): RandseedRoomSessionAdapter {
    return new RandseedRoomSessionAdapter(
      {
        onStatusChange: (status: RoomConnectionStatus) => {
          if (this.disposed) return;
          const isConnected = status === 'connected';
          this.patchState({
            roomSdkStatus: status,
            connected: isConnected,
            roomTransitioning:
              status === 'matching' || status === 'connecting' || status === 'reconnecting',
            ...(isConnected ? { connectionError: null } : {}),
          });
        },
        onPlayersChanged: (players: RoomPlayer[]) => {
          if (this.disposed) return;
          this.roomPlayers = players;
          this.syncRoomRosterToState(players);
        },
        onValidatedState: (wireState, snapshot) => {
          if (this.disposed) return;
          this.handleAuthoritativeSnapshot(wireState, snapshot);
        },
        onPendingChange: (pendingActionId) => {
          if (this.disposed) return;
          this.patchState({
            actionPending: pendingActionId !== null,
            pendingActionId,
          });
        },
        onError: (err) => {
          if (this.disposed) return;
          this.patchState({
            connectionError: err.message,
            roomTransitioning: false,
          });
          this.callbacks.onNotice?.(err.message);
        },
      },
      matchOptions
    );
  }

  private syncRoomRosterToState(players: RoomPlayer[]): void {
    const onlinePlayers = projectRoomPlayersToOnlineSummaries(players, this.state.activeTable);
    const myRoster = players.find((p) => p.playerId === this.state.playerId);
    const nextProfile =
      myRoster?.displayName?.trim() && this.state.profile
        ? { ...this.state.profile, displayName: myRoster.displayName.trim() }
        : this.state.profile;

    this.patchState({
      profile: nextProfile,
      lobby: {
        ...this.state.lobby,
        onlineCount: onlinePlayers.length,
        onlinePlayers,
      },
    });
  }

  private connectRoom(matchOptions: Record<string, JsonValue>): void {
    if (this.state.roomTransitioning) return;

    this.roomAdapter?.disconnect();
    this.roomPlayers = [];
    const adapter = this.createAdapter(matchOptions);
    this.roomAdapter = adapter;

    if (!adapter.available) {
      this.callbacks.onNotice?.(
        'Open inside RandSeed Sandbox / Player Shell to allocate a live Room.'
      );
      return;
    }

    this.lastOpenedMatchId = null;
    this.patchState({ roomTransitioning: true, connectionError: null });

    void adapter.connect().catch((err: unknown) => {
      if (this.disposed || this.roomAdapter !== adapter) return;
      const msg =
        err instanceof RoomClientError
          ? err.message
          : 'Unable to connect to RandSeed Room host.';
      this.patchState({
        connected: false,
        roomTransitioning: false,
        connectionError: msg,
      });
      this.callbacks.onNotice?.(msg);
    });
  }

  private leaveCurrentRoom(): void {
    this.lastOpenedMatchId = null;
    this.roomPlayers = [];
    this.roomAdapter?.disconnect();
    this.patchState({
      activeTable: null,
      connected: false,
      actionPending: false,
      pendingActionId: null,
      roomTransitioning: false,
      roomSdkStatus: 'idle',
    });
  }

  private handleAuthoritativeSnapshot(
    wireState: AuthoritativeWireState,
    snapshot: RoomSnapshot
  ): void {
    const alloc = this.roomAdapter?.allocation;
    const assignedPlayerId = alloc?.playerId ?? this.state.playerId;
    const assignedRoomId = alloc?.roomId ?? snapshot.matchId;

    const effectivePlayers =
      snapshot.players && snapshot.players.length > 0 ? snapshot.players : this.roomPlayers;
    if (snapshot.players && snapshot.players.length > 0) {
      this.roomPlayers = snapshot.players;
    }

    const { table, role, profile } = projectRoomSnapshotToTable(
      wireState,
      snapshot,
      assignedRoomId,
      assignedPlayerId,
      effectivePlayers
    );

    const prevTable = this.state.activeTable;
    playTableMoveSound(prevTable, table);

    const isNewMatch = this.lastOpenedMatchId !== table.tableId;
    this.lastOpenedMatchId = table.tableId;

    const onlinePlayers = projectRoomPlayersToOnlineSummaries(effectivePlayers, table);

    this.patchState({
      playerId: assignedPlayerId,
      connected: true,
      connectionError: null,
      activeTable: table,
      activeRole: role,
      roomTransitioning: false,
      lobby: {
        ...this.state.lobby,
        onlineCount: onlinePlayers.length,
        onlinePlayers,
      },
      ...(profile ? { profile } : {}),
    });

    this.agentBridge?.invalidateObservation();
    signalRandseedGameReady();

    if (isNewMatch) {
      this.callbacks.onTableOpened?.(role);
    }
  }

  private async submitGuardedRoomAction(
    adapter: RandseedRoomSessionAdapter,
    tableBefore: RoomTableSnapshot,
    action: ChessActionPayload
  ): Promise<void> {
    try {
      const receipt = await adapter.sendAction(action);
      if (this.disposed || this.roomAdapter !== adapter) return;

      if (receipt.status === 'applied') {
        if (action.type === 'move' && action.uci) {
          this.patchState({
            recordedFrames: appendRecordedMoveFrame(
              this.state.recordedFrames,
              tableBefore.fen,
              action.uci
            ),
          });
        }
        return;
      }

      if (receipt.status === 'unresolved') {
        this.callbacks.onNotice?.(
          'Action outcome unresolved on host — check the latest board before acting again.'
        );
        return;
      }

      const notice = formatActionRejectionNotice(receipt.code);
      if (notice) {
        this.callbacks.onNotice?.(notice);
      }
    } catch (err: unknown) {
      if (this.disposed || this.roomAdapter !== adapter) return;
      const msg =
        err instanceof RoomClientError
          ? err.message
          : 'Action submission did not confirm — check latest board state.';
      this.callbacks.onNotice?.(msg);
    }
  }

  private async handleReadyForNextMatch(adapter: RandseedRoomSessionAdapter): Promise<void> {
    this.patchState({ roomTransitioning: true });
    try {
      const receipt = await adapter.readyForNextMatch();
      if (this.disposed || this.roomAdapter !== adapter) return;
      this.patchState({ roomTransitioning: false });
      this.callbacks.onNotice?.(
        receipt.allReady
          ? 'Both players ready — starting next match.'
          : `Ready for next match (${receipt.readyCount}/${receipt.totalCount}).`
      );
    } catch (err: unknown) {
      if (this.disposed || this.roomAdapter !== adapter) return;
      this.patchState({ roomTransitioning: false });
      const msg =
        err instanceof RoomClientError ? err.message : 'Unable to signal ready for next match.';
      this.callbacks.onNotice?.(msg);
    }
  }

  private patchState(partial: Partial<ChessBackendState>): void {
    this.state = { ...this.state, ...partial };
    this.callbacks.onStateChange(this.state);
  }
}
