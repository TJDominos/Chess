import type {
  ChessBackendCallbacks,
  IChessBackendClient,
} from './contracts/chessBackendContract';

/**
 * Compile-time isolated edition factory (zero cross-edition bundling, zero fallback):
 * - Local Edition (`VITE_APP_EDITION=local` or `VITE_BACKEND_MODE=mock`):
 *   Bundles ONLY `MockChessBackendClient` (`src/mock/*`); strips `@randseed/game-sdk` live modules.
 * - Platform Edition (`VITE_APP_EDITION=platform` / `VITE_BACKEND_MODE=live`, default for deploy):
 *   Bundles ONLY `LiveChessBackendClient` (`src/services/live/*`); strips `src/mock/*` completely.
 */
export async function loadChessBackendClient(
  callbacks: ChessBackendCallbacks
): Promise<IChessBackendClient> {
  if (
    import.meta.env.VITE_APP_EDITION === 'local' ||
    import.meta.env.VITE_APP_EDITION === 'mock' ||
    import.meta.env.VITE_BACKEND_MODE === 'mock' ||
    import.meta.env.VITE_BACKEND_MODE === 'local'
  ) {
    const { MockChessBackendClient } = await import('../mock/mockChessBackend');
    return new MockChessBackendClient(callbacks);
  }

  const { LiveChessBackendClient } = await import('./live/liveChessBackend');
  return new LiveChessBackendClient(callbacks);
}
