import 'dotenv/config';
import { createGameServer } from '@randseed/server-sdk';
import { randseedChessGameServer } from '../game/randseedGameServer.ts';

/**
 * Pure RandSeed Room Host Container Entrypoint (`Room Host Protocol v1` + `Session Stream v1`).
 *
 * - Listens ONLY for trusted RandSeed Room Host callbacks (`/health`, `/manifest`, `/init`,
 *   `/tick`, `/onPlayerJoin`, `/onPlayerLeave`, `/isGameOver`, `/onCommand`, `/agent/*`, WS `/stream`).
 * - NEVER serves browser HTML/assets, NEVER opens custom `/ws`, and NEVER hosts a fake gateway.
 * - Persists game-owned match & rating records strictly through `platform.data` + Result Units v1.
 */
export function startRoomContainer(port = Number(process.env.PORT ?? 8080)): void {
  const configuredGameId = process.env.RANDSEED_GAME_ID?.trim();
  if (configuredGameId) {
    process.env.RANDSEED_GAME_ID = configuredGameId;
  } else {
    delete process.env.RANDSEED_GAME_ID;
  }

  const server = createGameServer(randseedChessGameServer, port);

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  console.log(
    `[ROOM-HOST] Chess Pro @randseed/server-sdk container listening on http://0.0.0.0:${port} (RANDSEED_GAME_ID=${configuredGameId ?? 'unset'})`
  );
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('startRoomContainer.ts') ||
    process.argv[1].endsWith('startRoomContainer.js') ||
    process.argv[1].endsWith('server.mjs'));

if (isDirectRun) {
  startRoomContainer();
}
