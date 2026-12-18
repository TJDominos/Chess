export type AppEdition = 'local' | 'platform';
export type BackendMode = 'mock' | 'live';

/**
 * Resolves the active application edition at build/startup time.
 *
 * Strictly isolated editions with zero cross-fallback:
 * - `'local'` (本地版): Standalone local game using `src/mock/*` + `localStorage`.
 *   Active when `VITE_APP_EDITION=local` or `VITE_BACKEND_MODE=mock|local`.
 *   Never loads `@randseed/game-sdk` network paths or calls Room Host endpoints.
 * - `'platform'` (平台版): Online RandSeed Platform build using `src/services/live/*`
 *   (`@randseed/game-sdk` `RoomClient` + `RuntimeClient` + `AgentGameBridge`).
 *   Default when building/deploying for RandSeed (`VITE_APP_EDITION=platform` or unset in prod build).
 *   Never imports `src/mock/*` and NEVER falls back to local mock state on error.
 */
export function getAppEdition(): AppEdition {
  if (typeof import.meta.env === 'undefined') {
    return 'platform';
  }

  const rawEdition = String(import.meta.env.VITE_APP_EDITION ?? '')
    .trim()
    .toLowerCase();
  if (rawEdition === 'local' || rawEdition === 'mock') {
    return 'local';
  }
  if (rawEdition === 'platform' || rawEdition === 'live') {
    return 'platform';
  }

  const rawBackend = String(import.meta.env.VITE_BACKEND_MODE ?? '')
    .trim()
    .toLowerCase();
  if (rawBackend === 'mock' || rawBackend === 'local') {
    return 'local';
  }

  return 'platform';
}

export function getBackendMode(): BackendMode {
  return getAppEdition() === 'local' ? 'mock' : 'live';
}

export function isLocalEdition(): boolean {
  return getAppEdition() === 'local';
}

export function isPlatformEdition(): boolean {
  return getAppEdition() === 'platform';
}

export function isLiveBackendMode(): boolean {
  return getBackendMode() === 'live';
}

export function isMockBackendMode(): boolean {
  return getBackendMode() === 'mock';
}
