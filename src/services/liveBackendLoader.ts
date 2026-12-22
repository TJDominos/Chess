import type {
  ChessBackendCallbacks,
  IChessBackendClient,
} from './contracts/chessBackendContract';
import { LiveChessBackendClient } from './live/liveChessBackend';

/**
 * Static entry-module backend loader for RandSeed Platform / Live builds.
 * Keeping `LiveChessBackendClient` (and `@randseed/game-sdk` `RoomClient`)
 * statically imported ensures the Room membership transport ships directly
 * inside the entry bundle rather than a non-preloaded lazy chunk.
 */
export async function loadChessBackendClient(
  callbacks: ChessBackendCallbacks
): Promise<IChessBackendClient> {
  return new LiveChessBackendClient(callbacks);
}
