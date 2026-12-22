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
  type RoomErrorDiagnosticSummary,
  type RoomJoinDiagnosticError,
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
import { resolveRoomBaseUrl } from './roomLifecycleGuard';

const GUARDED_HUMAN_ACTIONS = new Set<ChessActionPayload['type']>(['move', 'join_seat']);

export interface AuthoritativeWireState {
  version: number;
  matchId: string;
  fen: string;
  turn: ChessColor;
  status: string;
  [key: string]: JsonValue;
}

export function isAuthoritativeWireState(value: JsonValue): value is AuthoritativeWireState {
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

export function buildGuardedActionToken(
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

export interface StaleTickRetryCheck {
  error: unknown;
  action: ChessActionPayload;
  initialGuard: string | undefined;
  initialRoomId: string;
  initialMatchId: string;
  initialPlayerId: string;
  initialTick: number;
  status: RoomConnectionStatus;
  currentRoomId: string | undefined;
  currentPlayerId: string | undefined;
  latestSnapshot: Pick<RoomSnapshot, 'matchId' | 'tick'> | null;
  latestState: AuthoritativeWireState | null;
}

/**
 * Pure policy check for bounded single retry after an explicit un-queued `409 stale_tick`.
 * Ordinary 409, timeout, network error, or unresolved receipt MUST NOT auto-retry.
 */
export function canRetryStaleTickAction(check: StaleTickRetryCheck): string | null {
  const isExplicitStaleTick =
    check.error instanceof RoomClientError &&
    check.error.status === 409 &&
    check.error.inputConflict === 'stale_tick';

  if (!isExplicitStaleTick) return null;
  if (!GUARDED_HUMAN_ACTIONS.has(check.action.type)) return null;
  if (!isValidActionGuard(check.initialGuard)) return null;
  if (check.status !== 'connected') return null;
  if (!check.currentRoomId || check.currentRoomId !== check.initialRoomId) return null;
  if (!check.currentPlayerId || check.currentPlayerId !== check.initialPlayerId) return null;
  if (!check.latestSnapshot || !check.latestState) return null;
  if (check.latestSnapshot.matchId !== check.initialMatchId) return null;
  if (check.latestSnapshot.tick <= check.initialTick) return null;
  if (check.latestState.status !== 'active') return null;

  const reconciledGuard = buildGuardedActionToken(
    check.action,
    check.latestState,
    check.currentPlayerId
  );
  if (reconciledGuard !== check.initialGuard || !isValidActionGuard(reconciledGuard)) {
    return null;
  }
  return reconciledGuard;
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
  onJoinDiagnosticError?: (error: RoomJoinDiagnosticError) => void;
}

/**
 * Single-snapshot wrapper over `@randseed/game-sdk@0.17.0` `RoomClient`:
 * - UI & submissions share the exact same `RoomSnapshot`; never caches/overwrites `expectedTick`
 *   and never polls raw `/api/room/:roomId/state` to mutate actionable state.
 * - Attaches 1-128 byte ASCII `[A-Za-z0-9._:-]` `data.actionGuard` ONLY to guarded actions
 *   (`move`, `join_seat`).
 * - Confirms strictly on authoritative `RoomActionReceipt` (`applied` | `rejected` | `unresolved`),
 *   never on HTTP `202` queued status.
 * - Retries at most ONCE ONLY on explicit `409 stale_tick` (un-queued) after SDK snapshot
 *   reconciliation confirms same room/match/player, strictly newer tick, active match, and
 *   identical guard token; uses a new actionId. Never auto-resends on ordinary 409, timeout,
 *   network failure, or `unresolved` receipt.
 */
export class RandseedRoomSessionAdapter {
  private roomClient: RoomClient | null = null;
  private previousAgentView: AgentPlayerView | null = null;
  private latestSnapshot: RoomSnapshot | null = null;
  private latestState: AuthoritativeWireState | null = null;
  private pendingActionId: string | null = null;
  private terminalClosed = false;
  private awaitingFreshSnapshot = true;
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
        baseUrl: resolveRoomBaseUrl(),
        ...(matchOptions ? { matchOptions } : {}),
        refreshSession: () => refreshRandseedRoomSession(),
        onStatusChange: (status) => {
          if (this.terminalClosed) return;
          if (status === 'error') {
            this.terminalClosed = true;
            this.awaitingFreshSnapshot = true;
            this.setPendingAction(null);
          } else if (status === 'reconnecting' || status === 'matching' || status === 'idle') {
            this.awaitingFreshSnapshot = true;
            this.setPendingAction(null);
          }
          this.callbacks.onStatusChange?.(status);
        },
        onPlayersChanged: (players) => {
          if (this.terminalClosed) return;
          this.callbacks.onPlayersChanged?.(players);
        },
        onSnapshot: (snapshot) => {
          this.handleSnapshot(snapshot);
        },
        onAgentPlayerViewUnavailable: () => {
          this.previousAgentView = null;
        },
        onError: (err) => {
          if (this.terminalClosed) return;
          this.callbacks.onError?.(err);
        },
        ...(callbacks.onJoinDiagnosticError
          ? { onJoinDiagnosticError: callbacks.onJoinDiagnosticError }
          : {}),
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
      !this.terminalClosed &&
      !this.awaitingFreshSnapshot &&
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

  getErrorDiagnosticSummary(): RoomErrorDiagnosticSummary | undefined {
    return this.roomClient?.getErrorDiagnosticSummary();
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
    if (
      !this.roomClient ||
      this.roomClient.status !== 'connected' ||
      !this.latestState ||
      !this.latestSnapshot
    ) {
      throw new RoomClientError('NOT_CONNECTED', 'RoomClient is not connected with a valid snapshot.');
    }
    if (this.pendingActionId !== null) {
      throw new RoomClientError('INPUT_PENDING', 'Wait for the current action receipt.');
    }

    const initialRoomId = this.roomClient.allocation?.roomId ?? '';
    const initialPlayerId = this.roomClient.allocation?.playerId ?? '';
    const initialMatchId = this.latestSnapshot.matchId;
    const initialTick = this.latestSnapshot.tick;

    const isGuardedAction = GUARDED_HUMAN_ACTIONS.has(action.type);
    const initialGuard = isGuardedAction
      ? action.actionGuard && isValidActionGuard(action.actionGuard)
        ? action.actionGuard
        : buildGuardedActionToken(action, this.latestState, initialPlayerId)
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
      const receipt = await this.roomClient.sendAction(firstPayload, firstActionId);
      return this.verifyActionReceipt(receipt, firstActionId);
    } catch (error) {
      const reconciledGuard = canRetryStaleTickAction({
        error,
        action,
        initialGuard,
        initialRoomId,
        initialMatchId,
        initialPlayerId,
        initialTick,
        status: this.roomClient.status,
        currentRoomId: this.roomClient.allocation?.roomId,
        currentPlayerId: this.roomClient.allocation?.playerId,
        latestSnapshot: this.latestSnapshot,
        latestState: this.latestState,
      });

      if (reconciledGuard) {
        const retryActionId = createScopedActionId();
        this.setPendingAction(retryActionId);
        const retryReceipt = await this.roomClient.sendAction(
          this.serializePayload(action, reconciledGuard),
          retryActionId
        );
        return this.verifyActionReceipt(retryReceipt, retryActionId);
      }

      throw error;
    } finally {
      this.setPendingAction(null);
    }
  }

  private verifyActionReceipt(
    receipt: RoomActionReceipt,
    expectedActionId: string
  ): RoomActionReceipt {
    if (receipt.actionId && receipt.actionId !== expectedActionId) {
      return {
        ...receipt,
        status: 'unresolved',
        code: 'ACTION_RECEIPT_MISMATCH',
      };
    }
    return receipt;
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
    this.terminalClosed = true;
    this.awaitingFreshSnapshot = true;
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
    if (action.sortBy) {
      payload.sortBy = action.sortBy;
    }
    if (actionGuard) {
      payload.actionGuard = actionGuard;
    }
    return payload;
  }

  private handleSnapshot(snapshot: RoomSnapshot): void {
    // Terminal state (closed/error) MUST NEVER be reopened by a late snapshot
    if (this.terminalClosed || !this.roomClient || this.roomClient.status === 'error') {
      return;
    }
    const validatedState = readRoomSnapshotState(snapshot, isAuthoritativeWireState);
    if (this.latestSnapshot && this.latestSnapshot.matchId !== snapshot.matchId) {
      this.setPendingAction(null);
    }
    if (
      this.pendingActionId &&
      Array.isArray(snapshot.actionReceipts) &&
      snapshot.actionReceipts.some((r) => r.actionId === this.pendingActionId)
    ) {
      this.setPendingAction(null);
    }
    this.latestSnapshot = snapshot;
    this.latestState = validatedState;
    if (
      this.roomClient.status === 'connected' ||
      this.roomClient.status === 'connecting' ||
      this.roomClient.status === 'reconnecting'
    ) {
      this.awaitingFreshSnapshot = false;
    }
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
