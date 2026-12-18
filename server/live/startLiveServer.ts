import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

/**
 * Platform Edition Browser-Facing SPA Host (`BACKEND_MODE=platform` / `web`).
 *
 * Strict RandSeed architectural boundary:
 * - Serves ONLY browser HTML/JS/CSS assets (Vite middleware in dev, `dist/` in production).
 * - NEVER exposes Room Host container lifecycle endpoints (`/init`, `/tick`, `/stream`, `/agent/*`).
 * - NEVER mounts custom `/ws` sockets, fake `/api/room/*` gateways, or local mock fallbacks.
 * - Browser connects to RandSeed's trusted Room Gateway exclusively via `@randseed/game-sdk` `RoomClient`.
 */
export async function startLiveServer(port: number): Promise<void> {
  process.env.VITE_APP_EDITION = 'platform';
  process.env.VITE_BACKEND_MODE = 'live';
  const isProd = process.env.NODE_ENV === 'production';
  const app = express();

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      edition: 'platform',
      mode: 'live',
      runtime: 'platform-spa-host',
    });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
      define: {
        'import.meta.env.VITE_APP_EDITION': JSON.stringify('platform'),
        'import.meta.env.VITE_BACKEND_MODE': JSON.stringify('live'),
      },
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[PLATFORM EDITION] Chess Pro browser SPA server listening on http://0.0.0.0:${port} (RoomClient-only live path)`
    );
  });
}
