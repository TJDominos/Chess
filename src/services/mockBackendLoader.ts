import type {
  ChessBackendCallbacks,
  IChessBackendClient,
} from './contracts/chessBackendContract';
import { MockChessBackendClient } from '../mock/mockChessBackend';

/**
 * Static backend loader for isolated Local / Mock builds (`VITE_APP_EDITION=local`).
 * Swapped in at build/dev resolution time by `vite.config.ts` so `src/mock/*`
 * is never imported or bundled in Platform builds.
 */
export async function loadChessBackendClient(
  callbacks: ChessBackendCallbacks
): Promise<IChessBackendClient> {
  return new MockChessBackendClient(callbacks);
}
