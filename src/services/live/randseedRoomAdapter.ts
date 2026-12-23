import {
  RoomClient,
  RoomClientError,
  classifyAgentPlayerViewUpdate,
  createGameplayAction,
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
import gameplayProfile from '../../../randseed.gameplay.json' with { type: 'json' };
import { isValidActionGuard } from '../../shared/actionGuard';
import type { ChessActionPayload } from '../../shared/types';
import { refreshRandseedRoomSession } from './randseedSdkRuntime';
import { resolveRoomBaseUrl } from './roomLifecycleGuard';
import {
  GUARDED_HUMAN_ACTIONS,
  buildGuardedActionToken,
  canRetryStaleTickAction,
  isAuthoritativeWireState,
  type AuthoritativeWireState,
  type StaleTickRetryCheck,
} from './roomWireValidation';

export {
  buildGuardedActionToken,
  canRetryStaleTickAction,
  isAuthoritativeWireState,
  type AuthoritativeWireState,
  type StaleTickRetryCheck,
};

function createScopedActionId(): string {
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface RandseedRoomAdapterCallbacks {
  onStatusChange?: (status: RoomConnectionStatus) => void;
  onValidatedState?: (state: AuthoritativeWireState, snapshot: RoomSnapshot) => void;
  onPendingChange?: (pendingActionId: string | null) => void;
  onActionReconciled?: (receipt: RoomActionReceipt) => void;
  onPlayersChanged?: (players: RoomPlayer[]) => void;
  onError?: (error: RoomClientError) => void;
  onJoinDiagnosticError?: (error: RoomJoinDiagnosticError) => void;
}

export interface RandseedRoomClientLike {
  readonly status: RoomConnectionStatus;
  readonly allocation: RoomClient['allocation'];
  warm(): Promise<RoomWarmReceipt>;
  connect(): Promise<RoomSnapshot>;
  sendAction(action: JsonValue, actionId?: string): Promise<RoomActionReceipt>;
  readyForNextMatch(): Promise<RoomReadyReceipt>;
  measureRoundTripTime(timeoutMs?: number): Promise<number>;
  getPlayers(): RoomPlayer[];
  getErrorDiagnosticSummary(): RoomErrorDiagnosticSummary | undefined;
  disconnect(): void;
}

export type RandseedRoomClientFactory = (
  options: ConstructorParameters<typeof RoomClient>[0]
) => RandseedRoomClientLike;

/**
 * Single-snapshot wrapper over `@randseed/game-sdk@0.18.0` `RoomClient`:
 * - Configures numeric `observationProtocol: 2` for verified Observation v2 Play Workers.
 * - Uses `createGameplayAction(randseed.gameplay.json, ...)` for state-based guarded inputs
 *   (`move`, `join_seat`), leaving unrelated actions on their existing wire paths.
 * - Confirms completion strictly on a matching `applied` `RoomActionReceipt` (never HTTP `202`),
 *   clears pending on rejection or timeout, retains unresolved action IDs for delayed snapshot
 *   receipt reconciliation, and never blindly replays unresolved writes.
 */
export class RandseedRoomSessionAdapter {
  private roomClient: RandseedRoomClientLike | null = null;
  private previousAgentView: AgentPlayerView | null = null;
  private latestSnapshot: RoomSnapshot | null = null;
  private latestState: AuthoritativeWireState | null = null;
  private pendingActionId: string | null = null;
  private unresolvedActionIds = new Set<string>();
  private reconciledReceipts = new Map<string, RoomActionReceipt>();
  private terminalMode: 'none' | 'closed' | 'error' | 'disconnected' = 'none';
  private awaitingFreshSnapshot = true;
  private callbacks: RandseedRoomAdapterCallbacks;

  constructor(
    callbacks: RandseedRoomAdapterCallbacks,
    matchOptions?: Record<string, JsonValue>,
    clientFactory?: RandseedRoomClientFactory
  ) {
    this.callbacks = callbacks;

    if (!clientFactory) {
      let canonicalGameId: string | undefined;
      try {
        canonicalGameId = getRandseedGameId();
      } catch {
        canonicalGameId = undefined;
      }

      if (!canonicalGameId || typeof window === 'undefined') {
        return;
      }
    }

    const onStatusChange = (status: RoomConnectionStatus) => {
      if (this.terminalMode !== 'none') return;
      if (status === 'error') {
        this.terminalMode = 'error';
        this.awaitingFreshSnapshot = true;
        this.setPendingAction(null);
      } else if ((status as string) === 'closed') {
        this.terminalMode = 'closed';
        this.awaitingFreshSnapshot = true;
        this.setPendingAction(null);
      } else if (status === 'reconnecting' || status === 'matching' || status === 'idle') {
        this.awaitingFreshSnapshot = true;
        this.setPendingAction(null);
      }
      this.callbacks.onStatusChange?.(status);
    };

    const onPlayersChanged = (players: RoomPlayer[]) => {
      if (this.terminalMode !== 'none') return;
      this.callbacks.onPlayersChanged?.(players);
    };

    const onSnapshot = (snapshot: RoomSnapshot) => {
      this.handleSnapshot(snapshot);
    };

    const onAgentPlayerViewUnavailable = () => {
      this.previousAgentView = null;
    };

    const onError = (err: RoomClientError) => {
      if (this.terminalMode !== 'none') return;
      this.callbacks.onError?.(err);
    };

    try {
      const baseOptions = {
        baseUrl: resolveRoomBaseUrl(),
        ...(matchOptions ? { matchOptions } : {}),
        refreshSession: () => refreshRandseedRoomSession(),
        onStatusChange,
        onPlayersChanged,
        onSnapshot,
        onAgentPlayerViewUnavailable,
        onError,
        ...(callbacks.onJoinDiagnosticError
          ? { onJoinDiagnosticError: callbacks.onJoinDiagnosticError }
          : {}),
      };
      this.roomClient = clientFactory
        ? clientFactory({ ...baseOptions, observationProtocol: 2 })
        : new RoomClient({
            ...baseOptions,
            observationProtocol: 2,
          });
    } catch {
      this.roomClient = null;
    }
  }

  get available(): boolean { return this.roomClient !== null; }
  get status(): RoomConnectionStatus { return this.roomClient?.status ?? 'idle'; }
  get isActionPending(): boolean { return this.pendingActionId !== null; }

  get isReadyForInput(): boolean {
    return (
      this.terminalMode === 'none' &&
      !this.awaitingFreshSnapshot &&
      this.roomClient !== null &&
      this.roomClient.status === 'connected' &&
      this.latestSnapshot !== null &&
      this.latestState !== null &&
      this.pendingActionId === null
    );
  }

  get currentSnapshot(): RoomSnapshot | null { return this.latestSnapshot; }

  get currentState(): AuthoritativeWireState | null {
    return this.latestState;
  }

  get allocation() {
    return this.roomClient?.allocation ?? null;
  }

  getErrorDiagnosticSummary(): RoomErrorDiagnosticSummary | undefined {
    return this.roomClient?.getErrorDiagnosticSummary();
  }

  getUnresolvedActionIds(): string[] {
    return Array.from(this.unresolvedActionIds);
  }

  getReconciledReceipt(actionId: string): RoomActionReceipt | undefined {
    return this.reconciledReceipts.get(actionId);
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
    let activeActionId = firstActionId;

    this.setPendingAction(activeActionId);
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
        activeActionId = retryActionId;
        this.setPendingAction(retryActionId);
        try {
          const retryReceipt = await this.roomClient.sendAction(
            this.serializePayload(action, reconciledGuard),
            retryActionId
          );
          return this.verifyActionReceipt(retryReceipt, retryActionId);
        } catch (retryError) {
          this.retainIfUnresolvedError(retryActionId, retryError);
          throw retryError;
        }
      }

      this.retainIfUnresolvedError(firstActionId, error);
      throw error;
    } finally {
      if (this.pendingActionId === activeActionId) {
        this.setPendingAction(null);
      }
    }
  }

  private retainIfUnresolvedError(actionId: string, error: unknown): void {
    const isDefiniteRejection =
      error instanceof RoomClientError &&
      typeof error.status === 'number' &&
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408;
    if (!isDefiniteRejection) {
      this.unresolvedActionIds.add(actionId);
    }
  }

  private verifyActionReceipt(
    receipt: RoomActionReceipt,
    expectedActionId: string
  ): RoomActionReceipt {
    if (receipt.actionId && receipt.actionId !== expectedActionId) {
      this.unresolvedActionIds.add(expectedActionId);
      return {
        ...receipt,
        status: 'unresolved',
        code: 'ACTION_RECEIPT_MISMATCH',
      };
    }
    if (receipt.status === 'unresolved') {
      this.unresolvedActionIds.add(expectedActionId);
    } else {
      this.unresolvedActionIds.delete(expectedActionId);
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
    this.terminalMode = 'disconnected';
    this.awaitingFreshSnapshot = true;
    this.previousAgentView = null;
    this.latestSnapshot = null;
    this.latestState = null;
    this.unresolvedActionIds.clear();
    this.reconciledReceipts.clear();
    this.setPendingAction(null);
    this.roomClient?.disconnect();
  }

  private setPendingAction(actionId: string | null): void {
    if (this.pendingActionId === actionId) return;
    this.pendingActionId = actionId;
    this.callbacks.onPendingChange?.(actionId);
  }

  private serializePayload(action: ChessActionPayload, actionGuard?: string): JsonValue {
    const payload: Record<string, JsonValue> = { type: action.type };
    if (action.uci) payload.uci = action.uci;
    if (action.seat) payload.seat = action.seat;
    if (action.sortBy) payload.sortBy = action.sortBy;
    if (GUARDED_HUMAN_ACTIONS.has(action.type)) {
      return createGameplayAction(gameplayProfile, action.type, payload, actionGuard);
    }
    return payload;
  }

  private reconcileSnapshotReceipts(snapshot: RoomSnapshot): void {
    const receipts = snapshot.actionReceipts;
    if (!Array.isArray(receipts) || receipts.length === 0) return;
    for (const receipt of receipts) {
      if (!receipt || typeof receipt.actionId !== 'string') continue;
      if (this.unresolvedActionIds.has(receipt.actionId)) {
        this.unresolvedActionIds.delete(receipt.actionId);
        this.reconciledReceipts.set(receipt.actionId, receipt);
        this.callbacks.onActionReconciled?.(receipt);
      }
    }
  }

  private handleSnapshot(snapshot: RoomSnapshot): void {
    if (
      !this.roomClient ||
      this.terminalMode === 'disconnected' ||
      this.terminalMode === 'error' ||
      this.roomClient.status === 'error'
    ) {
      return;
    }
    const validatedState = readRoomSnapshotState(snapshot, isAuthoritativeWireState);
    if (this.terminalMode === 'closed') {
      if (validatedState.status !== 'active') {
        this.latestSnapshot = snapshot;
        this.latestState = validatedState;
        this.reconcileSnapshotReceipts(snapshot);
        this.callbacks.onValidatedState?.(validatedState, snapshot);
      }
      return;
    }
    if (this.latestSnapshot && this.latestSnapshot.matchId !== snapshot.matchId) {
      this.unresolvedActionIds.clear();
      this.reconciledReceipts.clear();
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
    this.reconcileSnapshotReceipts(snapshot);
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
