import 'dotenv/config';

const RAW_MODE = process.env.BACKEND_MODE?.trim().toLowerCase();
const HAS_PLATFORM_GAME_ID = Boolean(process.env.RANDSEED_GAME_ID?.trim());

type ServerRuntimeMode = 'local' | 'room' | 'platform';

const RESOLVED_MODE: ServerRuntimeMode =
  RAW_MODE === 'local' || RAW_MODE === 'mock'
    ? 'local'
    : RAW_MODE === 'room' ||
        (RAW_MODE !== 'web' && RAW_MODE !== 'platform' && RAW_MODE !== 'live' && HAS_PLATFORM_GAME_ID)
      ? 'room'
      : 'platform';

const DEFAULT_PORT = RESOLVED_MODE === 'room' ? 8080 : 3000;
const PORT = Number(process.env.PORT ?? DEFAULT_PORT);

async function main(): Promise<void> {
  if (RESOLVED_MODE === 'local') {
    const { startMockStaticServer } = await import('./server/mock/startMockStaticServer.ts');
    await startMockStaticServer(PORT);
    return;
  }

  if (RESOLVED_MODE === 'room') {
    const { startRoomContainer } = await import('./server/room/startRoomContainer.ts');
    startRoomContainer(PORT);
    return;
  }

  // Platform Edition browser-facing SPA server only — zero Room Host container endpoints or local mock fallback.
  const { startLiveServer } = await import('./server/live/startLiveServer.ts');
  await startLiveServer(PORT);
}

main().catch((err) => {
  console.error(`Failed to start Chess Pro (${RESOLVED_MODE} edition):`, err);
  process.exit(1);
});
