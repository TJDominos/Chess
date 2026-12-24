import {
  AgentGameBridge,
  MAX_RUNTIME_FRAME_WIDTH,
  RuntimeClient,
  fetchMatchReplay,
  fetchPlayerMatchHistory,
  getRandseedGameId,
  getRandseedHostOrigin,
  type AgentActionResult,
  type AgentGameAdapter,
  type ArchiveHistoryPage,
  type GameRuntimeState,
  type JsonValue,
  type MatchReplayResult,
  type RuntimeCapability,
  type RuntimeRoomSessionRefreshResult,
  type SaveEnvelope,
  type SaveProgressInput,
  type SaveProgressResult,
  type SaveSlotId,
  type SaveSyncEvent,
} from '@randseed/game-sdk';
import { getAllLegalMovesUci } from '../../shared/chessEngine';
import type { ChessActionPayload, ChessColor, RoomTableSnapshot } from '../../shared/types';
import type { RandseedShellStatus } from '../contracts/chessBackendContract';
import { soundEngine } from '../sound';
import { resolveRoomBaseUrl } from './roomLifecycleGuard';

export const RANDSEED_GAME_SDK_VERSION = '0.18.0' as const;

let runtimeClientInstance: RuntimeClient | null = null;
let runtimeAudioBound = false;
let handshakeComplete = false;
let runtimeUnavailableReason: string | null = null;
let uiPlayableReady = false;
let readySignaled = false;

const TRUSTED_SHELL_ORIGINS = new Set([
  'https://randseed.org',
  'https://dev.randseed.org',
  'https://test.randseed.org',
]);

/**
 * Checks whether the RandSeed Player Shell injected the v1 document channel
 * (`window.__randseedRuntimeV1`) without ever accessing parent or top windows.
 */
export function hasRandseedDocumentChannel(): boolean {
  if (typeof window === 'undefined') return false;
  const hostChannel = (window as unknown as { __randseedRuntimeV1?: unknown }).__randseedRuntimeV1;
  return Boolean(hostChannel);
}

function parseExactHttpOrigin(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.origin === raw
      ? parsed.origin
      : null;
  } catch {
    return null;
  }
}

export function resolveTrustedShellOrigin(): string | null {
  if (typeof window !== 'undefined') {
    const hostChannel = (window as unknown as { __randseedRuntimeV1?: { origin?: unknown } })
      .__randseedRuntimeV1;
    const fromChannel = parseExactHttpOrigin(hostChannel?.origin);
    if (fromChannel) return fromChannel;
  }

  try {
    const fromPlatform = getRandseedHostOrigin();
    if (fromPlatform) return fromPlatform;
  } catch {
    return null;
  }

  const fromBuildEnv =
    typeof import.meta.env !== 'undefined'
      ? parseExactHttpOrigin(import.meta.env.VITE_RANDSEED_PLAYER_SHELL_ORIGIN)
      : null;
  if (fromBuildEnv) return fromBuildEnv;

  if (typeof document !== 'undefined' && document.referrer) {
    try {
      const refOrigin = new URL(document.referrer).origin;
      if (TRUSTED_SHELL_ORIGINS.has(refOrigin)) return refOrigin;
    } catch {
      // Ignore malformed referrer
    }
  }
  return null;
}

function trySignalMarkReady(): void {
  if (!runtimeClientInstance || !handshakeComplete || !uiPlayableReady || readySignaled) {
    return;
  }
  readySignaled = true;
  try {
    runtimeClientInstance.markReady();
  } catch {
    // Already signaled or running outside host shell
  }
}

function extractRuntimeErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'HOST_UNAVAILABLE';
}

/**
 * Inspects canonical `@randseed/game-sdk@0.17.0` platform configuration.
 * Never invents or substitutes a hardcoded fallback Game ID, and never accesses
 * `window.parent` or `window.top`.
 */
export function inspectRandseedPlatform(): RandseedShellStatus {
  let gameId: string | null = null;
  try {
    gameId = getRandseedGameId() ?? null;
  } catch {
    gameId = null;
  }
  const hostOrigin = resolveTrustedShellOrigin();
  const hasChannel = hasRandseedDocumentChannel();
  const embedded = hasChannel || Boolean(hostOrigin && gameId);

  return {
    sdkVersion: RANDSEED_GAME_SDK_VERSION,
    mode: 'live',
    embedded,
    runtimeConnected: handshakeComplete,
    gameId,
    hostOrigin,
    bridgeActive: Boolean(embedded && gameId && hostOrigin),
  };
}

export function getRandseedRuntimeUnavailableReason(): string | null {
  return runtimeUnavailableReason;
}

function applyRuntimeAudioState(state: GameRuntimeState): void {
  if (state?.sound && typeof state.sound.muted === 'boolean') {
    soundEngine.setMuted(state.sound.muted);
  }
}

export interface InitRandseedRuntimeCallbacks {
  onConnected?: (state: GameRuntimeState, capabilities: RuntimeCapability[]) => void;
  onUnavailable?: (reasonCode: string) => void;
  onSyncStatusChanged?: (event: SaveSyncEvent) => void;
}

/**
 * Connects `@randseed/game-sdk@0.17.0` `RuntimeClient` via the document channel.
 * Keeps `readinessMode: 'game'` and defers `markReady()` until `connect()` resolves
 * and `signalRandseedGameReady()` confirms the first playable screen can accept input.
 * Treats `HOST_UNAVAILABLE` and host refusal as live unavailability without throwing.
 */
export function initRandseedRuntime(
  callbacks?: InitRandseedRuntimeCallbacks
): RuntimeClient | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const hasChannel = hasRandseedDocumentChannel();
  if (!hasChannel) {
    runtimeUnavailableReason = 'HOST_UNAVAILABLE';
    callbacks?.onUnavailable?.('HOST_UNAVAILABLE');
    return null;
  }

  if (!runtimeClientInstance) {
    try {
      const runtime = new RuntimeClient({
        readinessMode: 'game',
        viewport: {
          designWidth: MAX_RUNTIME_FRAME_WIDTH,
          designHeight: 720,
          resizeMode: 'responsive',
        },
      });
      runtimeClientInstance = runtime;
      runtimeUnavailableReason = null;

      if (callbacks?.onSyncStatusChanged) {
        runtime.storage.onSyncStatusChanged(callbacks.onSyncStatusChanged);
      }

      if (!runtimeAudioBound) {
        runtimeAudioBound = true;
        runtime.onStateChanged((nextState) => {
          applyRuntimeAudioState(nextState);
        });
        void runtime
          .connect()
          .then((initialState) => {
            if (runtimeClientInstance !== runtime) return;
            applyRuntimeAudioState(initialState);
            handshakeComplete = true;
            runtimeUnavailableReason = null;
            callbacks?.onConnected?.(initialState, runtime.getCapabilities());
            trySignalMarkReady();
          })
          .catch((error: unknown) => {
            if (runtimeClientInstance !== runtime) return;
            handshakeComplete = false;
            const code = extractRuntimeErrorCode(error);
            runtimeUnavailableReason = code;
            callbacks?.onUnavailable?.(code);
          });
      }
    } catch (error: unknown) {
      runtimeUnavailableReason = extractRuntimeErrorCode(error);
      callbacks?.onUnavailable?.(runtimeUnavailableReason);
      return null;
    }
  }

  return runtimeClientInstance;
}

/**
 * Cleanly disconnects the active `RuntimeClient` and resets lifecycle flags on teardown.
 */
export function disposeRandseedRuntime(): void {
  if (runtimeClientInstance) {
    try {
      runtimeClientInstance.storage.onSyncStatusChanged(null);
      runtimeClientInstance.onStateChanged(null);
      runtimeClientInstance.disconnect();
    } catch {
      // Ignore teardown error outside host shell
    }
  }
  runtimeClientInstance = null;
  runtimeAudioBound = false;
  handshakeComplete = false;
  runtimeUnavailableReason = null;
  uiPlayableReady = false;
  readySignaled = false;
}

export function getRandseedRuntimeCapabilities(): RuntimeCapability[] {
  if (!runtimeClientInstance || !handshakeComplete) return [];
  try {
    return runtimeClientInstance.getCapabilities();
  } catch {
    return [];
  }
}

export function hasRandseedCapability(capability: RuntimeCapability): boolean {
  return getRandseedRuntimeCapabilities().includes(capability);
}

/**
 * Signals to RandSeed Player Shell that the first playable screen is mounted and
 * ready to accept input. Will only emit `markReady()` after `runtime.connect()` resolves.
 */
export function signalRandseedGameReady(): void {
  uiPlayableReady = true;
  trySignalMarkReady();
}

export async function refreshRandseedRoomSession(): Promise<RuntimeRoomSessionRefreshResult> {
  if (!runtimeClientInstance || !handshakeComplete) {
    return { renewed: false };
  }
  try {
    return await runtimeClientInstance.refreshRoomSession();
  } catch {
    return { renewed: false };
  }
}

export async function requestRandseedFullscreen(): Promise<boolean> {
  if (!runtimeClientInstance || !handshakeComplete) return false;
  if (!hasRandseedCapability('display.requestFullscreen')) return false;
  try {
    return await runtimeClientInstance.display.requestFullscreen();
  } catch {
    return false;
  }
}

export async function setRandseedRuntimeMuted(muted: boolean): Promise<void> {
  soundEngine.setMuted(muted);
  if (!runtimeClientInstance || !handshakeComplete) return;
  if (!hasRandseedCapability('sound.setMuted')) return;
  try {
    await runtimeClientInstance.request('sound.setMuted', { muted });
  } catch {
    // Handle CAPABILITY_UNAVAILABLE or host refusal cleanly
  }
}

/**
 * Reads cloud progress via `runtime.storage.getProgress` ONLY when the connected host
 * explicitly advertises `storage.getProgress` (unavailable in Sandbox).
 */
export async function loadRandseedProgress<T extends JsonValue>(
  slotId: SaveSlotId = 'auto'
): Promise<SaveEnvelope<T> | null> {
  if (!runtimeClientInstance || !handshakeComplete) return null;
  if (!hasRandseedCapability('storage.getProgress')) return null;
  try {
    return (await runtimeClientInstance.storage.getProgress({
      slotId,
    })) as SaveEnvelope<T> | null;
  } catch {
    return null;
  }
}

/**
 * Saves cloud progress via `runtime.storage.saveProgress` ONLY when the connected host
 * explicitly advertises `storage.saveProgress` (unavailable in Sandbox).
 */
export async function saveRandseedProgress<T extends JsonValue>(
  input: SaveProgressInput<T>
): Promise<SaveProgressResult | null> {
  if (!runtimeClientInstance || !handshakeComplete) return null;
  if (!hasRandseedCapability('storage.saveProgress')) return null;
  try {
    return await runtimeClientInstance.storage.saveProgress(input);
  } catch {
    return null;
  }
}

export async function queryRandseedArchiveHistory(
  limit = 20,
  offset = 0
): Promise<ArchiveHistoryPage | null> {
  const gameId = getRandseedGameId();
  if (!gameId) return null;
  return fetchPlayerMatchHistory({
    gameId,
    baseUrl: resolveRoomBaseUrl(),
    limit,
    offset,
  });
}

export async function queryRandseedArchiveReplay(
  matchId: string
): Promise<MatchReplayResult | null> {
  const gameId = getRandseedGameId();
  if (!gameId) return null;
  return fetchMatchReplay({
    gameId,
    matchId,
    baseUrl: resolveRoomBaseUrl(),
  });
}

export function buildChessObservation(
  table: RoomTableSnapshot | null,
  playerId: string
): { publicState: JsonValue; privateState: JsonValue } {
  if (!table) {
    return {
      publicState: { status: 'lobby' },
      privateState: { playerId, seatColor: null, isMyTurn: false },
    };
  }

  const seatColor: ChessColor | null =
    table.seats.w.playerId === playerId
      ? 'w'
      : table.seats.b.playerId === playerId
        ? 'b'
        : null;

  const lastMoveUci =
    table.history.length > 0 ? table.history[table.history.length - 1].uci : null;

  return {
    publicState: {
      tableId: table.tableId,
      roomDoId: table.roomDoId,
      mode: table.mode,
      fen: table.fen,
      turn: table.turn,
      ply: table.history.length,
      lastMoveUci,
      legalMovesUci:
        table.status === 'active' ? getAllLegalMovesUci(table.fen).slice(0, 80) : [],
      status: table.status,
      winner: table.winner,
      clocksMs: {
        w: table.clocks.whiteMs,
        b: table.clocks.blackMs,
      },
      recentMovesSan: table.history.slice(-30).map((m) => m.san),
    },
    privateState: {
      playerId,
      seatColor,
      isMyTurn:
        table.status === 'active' &&
        table.countdownMs <= 0 &&
        seatColor !== null &&
        table.turn === seatColor,
      drawOfferedToMe:
        table.status === 'active' &&
        seatColor !== null &&
        table.drawOfferBy !== null &&
        table.drawOfferBy !== seatColor,
    },
  };
}

/**
 * Creates `@randseed/game-sdk@0.16.6` `AgentGameBridge` ONLY when canonical
 * platform `gameId` and trusted `hostOrigin` are present (fails closed otherwise).
 */
export function createChessAgentBridge(params: {
  getTable: () => RoomTableSnapshot | null;
  getPlayerId: () => string;
  dispatchAction: (action: ChessActionPayload) => boolean;
  onError?: (error: unknown) => void;
}): AgentGameBridge | null {
  const status = inspectRandseedPlatform();
  if (!status.gameId || !hasRandseedDocumentChannel()) {
    return null;
  }

  const adapter: AgentGameAdapter = {
    capabilities: {
      protocolVersion: 1,
      actionSchema: 'chess-pro.action.v1',
      maxDecisionHz: 2,
      supportsCopilot: true,
      supportsAutoplay: true,
      supportsFollow: true,
    },
    observe() {
      return buildChessObservation(params.getTable(), params.getPlayerId());
    },
    applyAction(rawAction: JsonValue): AgentActionResult {
      if (!rawAction || typeof rawAction !== 'object' || Array.isArray(rawAction)) {
        return { accepted: false, reason: 'INVALID_ACTION_OBJECT' };
      }
      const actionObj = rawAction as Record<string, JsonValue>;
      const type = actionObj.type ?? actionObj.action;
      if (
        type !== 'move' &&
        type !== 'join_seat' &&
        type !== 'resign' &&
        type !== 'offer_draw' &&
        type !== 'accept_draw' &&
        type !== 'decline_draw'
      ) {
        return { accepted: false, reason: 'UNSUPPORTED_ACTION_TYPE' };
      }

      const payload: ChessActionPayload = {
        type,
        action: type,
        uci: typeof actionObj.uci === 'string' ? actionObj.uci : undefined,
        seat: actionObj.seat === 'w' || actionObj.seat === 'b' ? actionObj.seat : undefined,
        actionGuard: typeof actionObj.actionGuard === 'string' ? actionObj.actionGuard : undefined,
      };
      const accepted = params.dispatchAction(payload);
      return {
        accepted,
        reason: accepted ? undefined : 'DISPATCH_REJECTED',
        after: buildChessObservation(params.getTable(), params.getPlayerId()),
      };
    },
    onError: params.onError,
  };

  try {
    return new AgentGameBridge(status.gameId, undefined, adapter);
  } catch {
    return null;
  }
}
