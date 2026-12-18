import {
  RoomClientError,
  type AgentGameBridge,
  type JsonValue,
  type RoomConnectionStatus,
  type RoomSnapshot,
} from '@randseed/game-sdk';
import { isLiveBackendMode } from '../../config/backendMode';
import type { ChessActionPayload, RoomTableSnapshot } from '../../shared/types';
import {
  createEmptyLobbySnapshot,
  type ChessBackendCallbacks,
  type ChessBackendState,
  type CreateChallengeInput,
  type IChessBackendClient,
  type OpenBotTableInput,
} from '../contracts/chessBackendContract';
import { soundEngine } from '../sound';
import { projectRoomSnapshotToTable } from './liveRoomProjector';
import { getSavedLiveDisplayName, saveLiveDisplayName } from './liveSessionHelpers';
import {
  RandseedRoomSessionAdapter,
  type AuthoritativeWireState,
} from './randseedRoomAdapter';
import {
  createChessAgentBridge,
  initRandseedRuntime,
  inspectRandseedPlatform,
  queryRandseedArchiveHistory,
  signalRandseedGameReady,
} from './randseedSdkRuntime';

/**
 * Production Live Real-Time Backend Client (`VITE_BACKEND_MODE=live`).
 *
 * Strictly compliant with `@randseed/game-sdk@0.15.0` + `@randseed/server-sdk`:
 * - ZERO custom `/ws` WebSockets, ZERO raw `/state` polling, ZERO mock fallback.
 * - Single authoritative `RoomClient` snapshot stream drives both rendering and `sendAction()`.
 * - Confirms mutations strictly via authoritative `RoomActionReceipt` (`applied`/`rejected`/`unresolved`).
 * - Defers `RuntimeClient.markReady()` until the first playable screen can accept input.
 */
export class LiveChessBackendClient implements IChessBackendClient {
  private callbacks: ChessBackendCallbacks;
  private state: ChessBackendState;
  private disposed = false;
  private agentBridge: AgentGameBridge | null = null;
  private roomAdapter: RandseedRoomSessionAdapter | null = null;
  private lastOpenedMatchId: string | null = null;

  constructor(callbacks: ChessBackendCallbacks) {
    if (!isLiveBackendMode()) {
      throw new Error('LiveChessBackendClient cannot be instantiated in mock mode.');
    }
    this.callbacks = callbacks;
    const shellStatus = inspectRandseedPlatform();
    this.state = {
      mode: 'live',
      playerId: '',
      connected: false,
      connectionError: null,
      profile: null,
      lobby: createEmptyLobbySnapshot(),
      leaderboard: [],
      history: [],
      activeTable: null,
      activeRole: 'player',
      actionPending: false,
      pendingActionId: null,
      roomTransitioning: false,
      shellStatus,
      roomSdkStatus: 'idle',
      recordedFrames: [],
    };
  }

  getState(): ChessBackendState {
    return this.state;
  }

  start(): void {
    this.disposed = false;

    initRandseedRuntime();

    this.agentBridge = createChessAgentBridge({
      getTable: () => this.state.activeTable,
      getPlayerId: () => this.state.playerId,
      dispatchAction: (action) => {
        const tbl = this.state.activeTable;
        if (!tbl) return false;
        return this.sendTableAction(tbl.tableId, action);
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
  }

  updateDisplayName(displayName: string): void {
    saveLiveDisplayName(displayName);
    if (this.state.profile) {
      this.patchState({
        profile: { ...this.state.profile, displayName: getSavedLiveDisplayName() ?? displayName },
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

  cancelChallenge(_challengeId: string): void {
    this.leaveCurrentRoom();
  }

  declineChallenge(_challengeId: string): void {
    // Matchmaking allocation is owned by the RandSeed Room allocator.
  }

  acceptChallenge(_challengeId: string): void {
    this.connectRoom({ mode: 'pvp' });
  }

  openBotTable(opts: OpenBotTableInput): void {
    this.connectRoom({
      mode: 'bot',
      botLevel: opts.botLevel,
      timeControlId: opts.timeControlId,
      sidePreference: opts.sidePreference,
      rated: opts.rated,
    });
  }

  setTableSpectators(_tableId: string, _allowSpectators: boolean): void {
    // Room visibility is enforced by the trusted RandSeed Room Host.
  }

  joinTable(_tableId: string): void {
    this.connectRoom({ mode: 'pvp' });
  }

  leaveTable(_tableId: string): void {
    this.leaveCurrentRoom();
  }

  sendTableAction(tableId: string, action: ChessActionPayload): boolean {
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

  requestLeaderboard(_sortBy: 'elo' | 'seasonScore'): void {
    // Platform rankings are computed from authoritative Result Units v1.
  }

  requestHistory(limit = 40): void {
    if (!this.state.shellStatus.gameId) return;
    void queryRandseedArchiveHistory(limit)
      .then(() => {
        // Archive query verified; detailed match replays load via fetchMatchReplay on demand.
      })
      .catch(() => {
        // Ignore archive fetch error outside authenticated RandSeed host
      });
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

  private connectRoom(matchOptions: Record<string, JsonValue>): void {
    if (this.state.roomTransitioning) return;

    this.roomAdapter?.disconnect();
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

    const { table, role, profile } = projectRoomSnapshotToTable(
      wireState,
      snapshot,
      assignedRoomId,
      assignedPlayerId
    );

    const prevTable = this.state.activeTable;
    this.playMoveFeedback(prevTable, table);

    const isNewMatch = this.lastOpenedMatchId !== table.tableId;
    this.lastOpenedMatchId = table.tableId;

    this.patchState({
      playerId: assignedPlayerId,
      connected: true,
      connectionError: null,
      activeTable: table,
      activeRole: role,
      roomTransitioning: false,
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
          const nextFrames = [
            ...this.state.recordedFrames.slice(-199),
            {
              sequence: this.state.recordedFrames.length + 1,
              fenBefore: tableBefore.fen,
              uci: action.uci,
              recordedAt: Date.now(),
            },
          ];
          this.patchState({ recordedFrames: nextFrames });
        }
        return;
      }

      if (receipt.status === 'unresolved') {
        this.callbacks.onNotice?.(
          'Action outcome unresolved on host — check the latest board before acting again.'
        );
        return;
      }

      const code = receipt.code ?? 'INVALID_ACTION';
      if (code === 'BOT_DECLINED_DRAW') {
        this.callbacks.onNotice?.('Bot declined the draw offer.');
      } else if (code === 'ACTION_PRECONDITION_FAILED') {
        this.callbacks.onNotice?.(
          'Board state changed — please confirm your move on the latest position.'
        );
      } else if (code !== 'NOT_YOUR_TURN' && code !== 'MATCH_STARTING') {
        this.callbacks.onNotice?.(`Action rejected: ${code.toLowerCase().replace(/_/g, ' ')}`);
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

  private playMoveFeedback(prev: RoomTableSnapshot | null, next: RoomTableSnapshot): void {
    if (!prev || prev.tableId !== next.tableId) return;
    if (next.history.length > prev.history.length) {
      const lastMove = next.history[next.history.length - 1];
      if (next.status !== 'active') {
        soundEngine.playGameOver();
      } else if (lastMove.san.includes('+') || lastMove.san.includes('#')) {
        soundEngine.playCheck();
      } else if (lastMove.captured) {
        soundEngine.playCapture();
      } else {
        soundEngine.playMove();
      }
    } else if (prev.status === 'active' && next.status !== 'active') {
      soundEngine.playGameOver();
    }
  }
}
