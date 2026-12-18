import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

/**
 * Dedicated Local Edition server (`BACKEND_MODE=local` / `BACKEND_MODE=mock`).
 * Runs the standalone browser game with local Bot simulation and `localStorage` persistence.
 * Mounts zero RandSeed Room Host routes, zero WebSockets, and zero platform backend dependencies.
 */
export async function startMockStaticServer(port: number): Promise<void> {
  process.env.VITE_APP_EDITION = 'local';
  process.env.VITE_BACKEND_MODE = 'mock';
  const isProd = process.env.NODE_ENV === 'production';

  const app = express();

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      edition: 'local',
      mode: 'mock',
      runtime: 'local-edition-static',
    });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
      define: {
        'import.meta.env.VITE_APP_EDITION': JSON.stringify('local'),
        'import.meta.env.VITE_BACKEND_MODE': JSON.stringify('mock'),
      },
    });
    app.use(vite.middlewares);
  } else {
    const localDistDir = path.resolve(process.cwd(), 'dist-local');
    const distDir = fs.existsSync(localDistDir)
      ? localDistDir
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[LOCAL EDITION] Chess Pro standalone local server listening on http://0.0.0.0:${port}`
    );
  });
}
