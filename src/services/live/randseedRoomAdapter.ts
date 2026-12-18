import {
  RoomClient,
  RoomClientError,
  classifyAgentPlayerViewUpdate,
  getRandseedGameId,
  readAgentPlayerView,
  readRoomSnapshotState,
  type AgentPlayerView,
  type JsonValue,
  type RoomActionReceipt,
  type RoomConnectionStatus,
  type RoomPlayer,
  type RoomReadyReceipt,
  type RoomSnapshot,
  type RoomWarmReceipt,
} from '@randseed/game-sdk';
import {
  buildJoinSeatActionGuard,
  buildMoveActionGuard,
  isValidActionGuard,
} from '../../shared/actionGuard';
import type { ChessActionPayload, ChessColor } from '../../shared/types';
import { refreshRandseedRoomSession } from './randseedSdkRuntime';

const GUARDED_HUMAN_ACTIONS = new Set<ChessActionPayload['type']>(['move', 'join_seat']);

export interface AuthoritativeWireState {
  version: number;
  matchId: string;
  fen: string;
  turn: ChessColor;
  status: string;
  [key: string]: JsonValue;
}

function isAuthoritativeWireState(value: JsonValue): value is AuthoritativeWireState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, JsonValue>;
  return (
    typeof obj.version === 'number' &&
    typeof obj.matchId === 'string' &&
    typeof obj.fen === 'string' &&
    (obj.turn === 'w' || obj.turn === 'b') &&
    typeof obj.status === 'string'
  );
}

function getSeatOwnerFromWireState(
  state: AuthoritativeWireState,
  color: ChessColor
): string {
  const seats = state.seats;
  if (!seats || typeof seats !== 'object' || Array.isArray(seats)) return '';
  const seat = (seats as Record<string, JsonValue>)[color];
  if (!seat || typeof seat !== 'object' || Array.isArray(seat)) return '';
  const pid = (seat as Record<string, JsonValue>).playerId;
  return typeof pid === 'string' ? pid : '';
}

function buildGuardedActionToken(
  action: ChessActionPayload,
  state: AuthoritativeWireState,
  playerId: string
): string | undefined {
  const ply = Array.isArray(state.history) ? state.history.length : 0;
  if (action.type === 'move') {
    return buildMoveActionGuard({
      matchId: state.matchId,
      ply,
      fen: state.fen,
      turn: state.turn,
      seatPlayerId: playerId,
    });
  }
  if (action.type === 'join_seat') {
    return buildJoinSeatActionGuard({
      matchId: state.matchId,
      seat: action.seat,
      ply,
      whitePlayerId: getSeatOwnerFromWireState(state, 'w'),
      blackPlayerId: getSeatOwnerFromWireState(state, 'b'),
    });
  }
  return undefined;
}

function createScopedActionId(): string {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface RandseedRoomAdapterCallbacks {
  onStatusChange?: (status: RoomConnectionStatus) => void;
  onValidatedState?: (state: AuthoritativeWireState, snapshot: RoomSnapshot) => void;
  onPendingChange?: (pendingActionId: string | null) => void;
  onPlayersChanged?: (players: RoomPlayer[]) => void;
  onError?: (error: RoomClientError) => void;
}

/**
 * Single-snapshot wrapper over `@randseed/game-sdk@0.14.0` `RoomClient`:
 * - UI & submissions share the exact same `RoomSnapshot`; never caches/overwrites `expectedTick`
 *   and never polls raw `/api/room/:roomId/state` to mutate actionable state.
 * - Attaches 1-128 byte ASCII `[A-Za-z0-9._:-]` `data.actionGuard` ONLY to manifest-declared
 *   `guardedHumanActions` (`move`, `join_seat`).
 * - Confirms strictly on authoritative `RoomActionReceipt` (`applied` | `rejected` | `unresolved`),
 *   never on HTTP `202` queued status.
 * - Retries at most ONCE ONLY on explicit `409 stale_tick` (un-queued) after SDK snapshot
 *   reconciliation verifies the exact same guard token; never auto-resends on ordinary 409,
 *   timeout, network failure, or `unresolved` receipt.
 */
export class RandseedRoomSessionAdapter {
  private roomClient: RoomClient | null = null;
  private previousAgentView: AgentPlayerView | null = null;
  private latestSnapshot: RoomSnapshot | null = null;
  private latestState: AuthoritativeWireState | null = null;
  private pendingActionId: string | null = null;
  private callbacks: RandseedRoomAdapterCallbacks;

  constructor(callbacks: RandseedRoomAdapterCallbacks, matchOptions?: Record<string, JsonValue>) {
    this.callbacks = callbacks;

    let canonicalGameId: string | undefined;
    try {
      canonicalGameId = getRandseedGameId();
    } catch {
      canonicalGameId = undefined;
    }

    if (!canonicalGameId || typeof window === 'undefined') {
      return;
    }

    try {
      this.roomClient = new RoomClient({
        baseUrl: new URL('./', window.location.href).href,
        ...(matchOptions ? { matchOptions } : {}),
        refreshSession: () => refreshRandseedRoomSession(),
        onStatusChange: (status) => {
          if (status !== 'connected') {
            this.setPendingAction(null);
          }
          this.callbacks.onStatusChange?.(status);
        },
        onPlayersChanged: (players) => {
          this.callbacks.onPlayersChanged?.(players);
        },
        onSnapshot: (snapshot) => {
          this.handleSnapshot(snapshot);
        },
        onAgentPlayerViewUnavailable: () => {
          this.previousAgentView = null;
        },
        onError: (err) => {
          this.callbacks.onError?.(err);
        },
      });
    } catch {
      this.roomClient = null;
    }
  }

  get available(): boolean {
    return this.roomClient !== null;
  }

  get status(): RoomConnectionStatus {
    return this.roomClient?.status ?? 'idle';
  }

  get isActionPending(): boolean {
    return this.pendingActionId !== null;
  }

  get isReadyForInput(): boolean {
    return (
      this.roomClient !== null &&
      this.roomClient.status === 'connected' &&
      this.latestSnapshot !== null &&
      this.latestState !== null &&
      this.pendingActionId === null
    );
  }

  get currentSnapshot(): RoomSnapshot | null {
    return this.latestSnapshot;
  }

  get currentState(): AuthoritativeWireState | null {
    return this.latestState;
  }

  get allocation() {
    return this.roomClient?.allocation ?? null;
  }

  async warm(): Promise<RoomWarmReceipt | null> {
    if (!this.roomClient) return null;
    return this.roomClient.warm();
  }

  async connect(): Promise<RoomSnapshot> {
    if (!this.roomClient) {
      throw new RoomClientError(
        'GAME_ID_UNAVAILABLE',
        'Deploy or configure canonical Randseed Game ID before connecting RoomClient.'
      );
    }
    const snapshot = await this.roomClient.connect();
    this.handleSnapshot(snapshot);
    return snapshot;
  }

  /**
   * Submits an action via `RoomClient.sendAction()` using the SDK's own authoritative `expectedTick`.
   * Resolves ONLY after receiving an authoritative `RoomActionReceipt` (`applied` / `rejected` / `unresolved`).
   */
  async sendAction(action: ChessActionPayload, actionId?: string): Promise<RoomActionReceipt> {
    if (!this.roomClient || this.roomClient.status !== 'connected' || !this.latestState) {
      throw new RoomClientError('NOT_CONNECTED', 'RoomClient is not connected with a valid snapshot.');
    }
    if (this.pendingActionId !== null) {
      throw new RoomClientError('INPUT_PENDING', 'Wait for the current action receipt.');
    }

    const playerId = this.roomClient.allocation?.playerId ?? '';
    const isGuardedAction = GUARDED_HUMAN_ACTIONS.has(action.type);
    const initialGuard = isGuardedAction
      ? action.actionGuard && isValidActionGuard(action.actionGuard)
        ? action.actionGuard
        : buildGuardedActionToken(action, this.latestState, playerId)
      : undefined;

    if (isGuardedAction && !isValidActionGuard(initialGuard)) {
      throw new RoomClientError(
        'INVALID_INPUT',
        'actionGuard must be 1-128 ASCII bytes matching [A-Za-z0-9._:-].'
      );
    }

    const firstActionId = actionId ?? action.actionId ?? createScopedActionId();
    const firstPayload = this.serializePayload(action, initialGuard);

    this.setPendingAction(firstActionId);
    try {
      return await this.roomClient.sendAction(firstPayload, firstActionId);
    } catch (error) {
      // ONLY explicit 409 stale_tick (never queued) + guarded action + reconciled identical guard token -> retry ONCE.
      // Ordinary 409, timeout, network error, or unresolved receipt MUST NOT auto-retry.
      const isExplicitStaleTick =
        error instanceof RoomClientError &&
        error.status === 409 &&
        error.inputConflict === 'stale_tick';

      if (
        isExplicitStaleTick &&
        isGuardedAction &&
        initialGuard &&
        this.roomClient.status === 'connected' &&
        this.latestState &&
        this.latestState.status === 'active'
      ) {
        const reconciledGuard = buildGuardedActionToken(action, this.latestState, playerId);
        if (reconciledGuard === initialGuard && isValidActionGuard(reconciledGuard)) {
          const retryActionId = createScopedActionId();
          this.setPendingAction(retryActionId);
          return await this.roomClient.sendAction(
            this.serializePayload(action, reconciledGuard),
            retryActionId
          );
        }
      }

      throw error;
    } finally {
      this.setPendingAction(null);
    }
  }

  async readyForNextMatch(): Promise<RoomReadyReceipt> {
    if (!this.roomClient) {
      throw new RoomClientError('NOT_CONNECTED', 'RoomClient is not initialized.');
    }
    return this.roomClient.readyForNextMatch();
  }

  async measureRoundTripTime(timeoutMs?: number): Promise<number> {
    if (!this.roomClient) {
      throw new RoomClientError('NOT_CONNECTED', 'RoomClient is not initialized.');
    }
    return this.roomClient.measureRoundTripTime(timeoutMs);
  }

  getPlayers(): RoomPlayer[] {
    if (!this.roomClient) return [];
    try {
      return this.roomClient.getPlayers();
    } catch {
      return [];
    }
  }

  disconnect(): void {
    this.previousAgentView = null;
    this.latestSnapshot = null;
    this.latestState = null;
    this.setPendingAction(null);
    this.roomClient?.disconnect();
  }

  private setPendingAction(actionId: string | null): void {
    if (this.pendingActionId === actionId) return;
    this.pendingActionId = actionId;
    this.callbacks.onPendingChange?.(actionId);
  }

  private serializePayload(action: ChessActionPayload, actionGuard?: string): JsonValue {
    const payload: Record<string, JsonValue> = {
      type: action.type,
    };
    if (action.uci) {
      payload.uci = action.uci;
    }
    if (action.seat) {
      payload.seat = action.seat;
    }
    if (actionGuard) {
      payload.actionGuard = actionGuard;
    }
    return payload;
  }

  private handleSnapshot(snapshot: RoomSnapshot): void {
    const validatedState = readRoomSnapshotState(snapshot, isAuthoritativeWireState);
    if (this.latestSnapshot && this.latestSnapshot.matchId !== snapshot.matchId) {
      this.setPendingAction(null);
    }
    this.latestSnapshot = snapshot;
    this.latestState = validatedState;
    this.callbacks.onValidatedState?.(validatedState, snapshot);

    if (snapshot.agentPlayer || snapshot.agentPlayerViewStatus === 'ready') {
      try {
        const allocation = this.roomClient?.allocation;
        const view = readAgentPlayerView(snapshot, allocation?.playerId, allocation?.roomId);
        const update = classifyAgentPlayerViewUpdate(this.previousAgentView, view);
        if (update.kind !== 'stale' && update.kind !== 'duplicate') {
          this.previousAgentView = view;
        }
      } catch {
        this.previousAgentView = null;
      }
    }
  }
}
