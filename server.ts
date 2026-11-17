import 'dotenv/config';
import http from 'http';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { closeDatabase, db, ensureAdminFromEnv } from './src/db/index.ts';
import { createApiApp } from './src/server/app.ts';
import { getActiveStorageDriver } from './src/server/storage.ts';

async function startServer() {
  const storageDriver = getActiveStorageDriver();
  const isProd = process.env.NODE_ENV === 'production';

  // Ensure configured env admin exists when ADMIN_EMAIL/ADMIN_PASSWORD are provided,
  // without crashing startup if Cloud SQL is waking from scale-to-zero.
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    try {
      await ensureAdminFromEnv(db);
    } catch (err) {
      console.warn(
        '[startup] Deferred admin env initialization:',
        err instanceof Error ? err.message : 'Unknown error'
      );
    }
  }

  console.log(
    `[persistence] Database: Cloud SQL PostgreSQL | Storage driver: ${storageDriver}`
  );

  const app = createApiApp({ db });
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(404).send('Production build missing. Run npm run build first.');
      }
    });
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] Received ${signal}, closing HTTP server and SQL pool...`);
    httpServer.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
    setTimeout(async () => {
      await closeDatabase();
      process.exit(0);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Shiv Rajawat portfolio server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch(async (err) => {
  console.error('Server startup failed:', err);
  await closeDatabase();
  process.exit(1);
});
