/**
 * Compiled ESM re-export barrel exposing actual Chess Pro game modules for
 * `@randseed/cli preflight` plain-Node quality scenarios (`test/randseed/*.test.mjs`).
 * Built alongside `build/server.mjs` (never packaged into the production archive).
 */
export { RoomClientError } from '@randseed/game-sdk';
export {
  CHESS_MATCH_RECORDS_COLLECTION,
  CHESS_SEAT_STATS_COLLECTION,
  ChessPlatformDataStore,
  toSeatStatsKey,
} from './chessDataStore.ts';
export {
  advanceAuthoritativeClock,
  resolveAuthoritativeTimestampMs,
} from './clockController.ts';
export {
  ChessViewProjectionCache,
  projectStateForPlayer,
} from './playerViewProjector.ts';
export { createRandseedChessGameServer } from './randseedGameServer.ts';
export { INITIAL_FEN } from '../../src/shared/chessEngine.ts';
export {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  hydratePlayerProfile,
} from '../../src/shared/league.ts';
export { mapArchiveHistoryToRecords } from '../../src/services/live/liveArchiveMapper.ts';
export { LiveChessBackendClient } from '../../src/services/live/liveChessBackend.ts';
export {
  buildGuardedActionToken,
  canRetryStaleTickAction,
  RandseedRoomSessionAdapter,
} from '../../src/services/live/randseedRoomAdapter.ts';
export {
  inspectRandseedPlatform,
  RANDSEED_GAME_SDK_VERSION,
} from '../../src/services/live/randseedSdkRuntime.ts';
export {
  mergeAndDeduplicateMatchHistory,
  resolveRoomBaseUrl,
  RoomEpochGate,
  shouldRetryRoomConnectOnce,
} from '../../src/services/live/roomLifecycleGuard.ts';
