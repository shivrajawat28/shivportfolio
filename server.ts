import 'dotenv/config';
import http from 'http';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  closeDatabase,
  db,
  ensureAdminFromEnv,
  ensureFertobotSlugMigration,
} from './src/db/index.ts';
import { createApiApp } from './src/server/app.ts';
import { renderSeoHtmlDocument } from './src/server/seo.ts';
import { getActiveStorageDriver } from './src/server/storage.ts';

function isAssetOrInternalPath(pathname: string): boolean {
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/assets/')
  ) {
    return true;
  }
  const base = path.posix.basename(pathname);
  return (
    base === 'robots.txt' ||
    base === 'sitemap.xml' ||
    base === 'llms.txt' ||
    /\.(?:js|mjs|ts|tsx|css|map|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|eot|json|webmanifest|xml|txt|pdf)$/i.test(
      base
    )
  );
}

async function sendSeoResponse(params: {
  res: Response;
  templateHtml: string;
  pathname: string;
}) {
  const rendered = await renderSeoHtmlDocument({
    templateHtml: params.templateHtml,
    pathname: params.pathname,
    db,
  });

  if (rendered.redirectTo) {
    params.res.redirect(rendered.status, rendered.redirectTo);
    return;
  }

  if (rendered.xRobotsTag) {
    params.res.setHeader('X-Robots-Tag', rendered.xRobotsTag);
  }
  params.res.setHeader('Content-Type', 'text/html; charset=utf-8');
  params.res.setHeader('Cache-Control', 'no-cache');
  params.res.status(rendered.status).send(rendered.html);
}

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

  try {
    await ensureFertobotSlugMigration(db);
  } catch (err) {
    console.warn(
      '[startup] Deferred FertoBot slug migration:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }

  console.log(
    `[persistence] Database: Cloud SQL PostgreSQL | Storage driver: ${storageDriver}`
  );

  const app = createApiApp({ db });
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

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
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req: Request, res: Response, next) => {
      if (isAssetOrInternalPath(req.path)) {
        next();
        return;
      }
      try {
        const rawTemplate = fs.readFileSync(
          path.resolve(process.cwd(), 'index.html'),
          'utf-8'
        );
        const transformed = await vite.transformIndexHtml(
          req.originalUrl,
          rawTemplate
        );
        await sendSeoResponse({
          res,
          templateHtml: transformed,
          pathname: req.path,
        });
      } catch (err) {
        if (err instanceof Error) {
          vite.ssrFixStacktrace(err);
        }
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const rel = path.relative(distDir, filePath).replace(/\\/g, '/');
          if (
            rel.startsWith('assets/') ||
            rel.startsWith('src/assets/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            /\.(?:ico|png|jpg|jpeg|webp|svg|webmanifest)$/i.test(rel)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );

    const indexHtmlPath = path.join(distDir, 'index.html');
    const cachedTemplate = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf-8')
      : null;

    app.get('*', async (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (isAssetOrInternalPath(req.path)) {
        res.status(404).type('text/plain').send('Asset not found.');
        return;
      }
      const templateHtml =
        cachedTemplate ||
        (fs.existsSync(indexHtmlPath)
          ? fs.readFileSync(indexHtmlPath, 'utf-8')
          : null);
      if (!templateHtml) {
        res.status(503).send('Production build missing. Run npm run build first.');
        return;
      }
      try {
        await sendSeoResponse({
          res,
          templateHtml,
          pathname: req.path,
        });
      } catch (err) {
        next(err);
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
