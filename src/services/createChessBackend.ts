/**
 * Compile-time isolated edition factory (zero cross-edition bundling, zero fallback):
 * - Platform Edition (`VITE_APP_EDITION=platform` / `VITE_BACKEND_MODE=live`, default for deploy):
 *   Statically bundles `LiveChessBackendClient` (`src/services/live/*`) and `@randseed/game-sdk`
 *   `RoomClient` + Room membership transport directly into the entry module; strips `src/mock/*`.
 * - Local Edition (`VITE_APP_EDITION=local` or `VITE_BACKEND_MODE=mock`):
 *   `vite.config.ts` resolves `./liveBackendLoader` to `./mockBackendLoader`, statically bundling
 *   ONLY `MockChessBackendClient` (`src/mock/*`) and stripping `@randseed/game-sdk` live modules.
 */
export { loadChessBackendClient } from './liveBackendLoader';
