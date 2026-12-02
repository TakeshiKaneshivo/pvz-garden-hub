import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import { attachSessionMiddleware } from './auth.js';
import { loadConfig, type ServerConfig } from './config.js';
import { openDatabase } from './db.js';
import { createAuthRouter } from './routes/auth.js';
import { createLeaderboardRouter } from './routes/leaderboard.js';
import { createSavesRouter } from './routes/saves.js';
import { cleanupOrphanTmpFiles } from './storage.js';

export interface AppInstance {
  app: Express;
  db: Database.Database;
  config: ServerConfig;
  close: () => void;
}

function setAssetHeaders(res: Response, filePath: string): void {
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (filePath.endsWith('.wasm')) {
    res.setHeader('Content-Type', 'application/wasm');
  } else if (filePath.endsWith('.bin')) {
    // .bin payloads are already pre-gzipped; never advertise Content-Encoding: gzip
    res.setHeader('Content-Type', 'application/octet-stream');
    res.removeHeader('Content-Encoding');
  } else if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  }
}

function setStaticHeaders(res: Response, filePath: string): void {
  if (filePath.endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (filePath.endsWith('.wasm')) {
    res.setHeader('Content-Type', 'application/wasm');
  } else if (filePath.endsWith('.webmanifest')) {
    res.setHeader('Content-Type', 'application/manifest+json');
  }
}

const BUNDLE_PUT_RE = /^\/api\/saves\/[^/]+\/bundle\/?$/;
const CONFLICT_COPY_POST_RE = /^\/api\/saves\/[^/]+\/conflict-copy\/?$/;

function isBundleUploadRoute(req: Request): boolean {
  return (
    (req.method === 'PUT' && BUNDLE_PUT_RE.test(req.path)) ||
    (req.method === 'POST' && CONFLICT_COPY_POST_RE.test(req.path))
  );
}

export function createApp(overrides: Partial<ServerConfig> = {}): AppInstance {
  const config = loadConfig(overrides);
  const db = openDatabase(config.dataDir);
  cleanupOrphanTmpFiles(config.dataDir);

  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(cookieParser());
  const defaultJsonParser = express.json({ limit: '256kb' });
  app.use((req, res, next) => {
    if (isBundleUploadRoute(req)) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  app.use('/api', attachSessionMiddleware(db, config));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.get('/api/config', (_req, res) => {
    res.status(200).json({ defaultLang: config.defaultLang });
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/saves', createSavesRouter(db, config));
  app.use('/api/leaderboard', createLeaderboardRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve assets-manifest.json with no-cache
  app.get('/assets-manifest.json', (_req, res, next) => {
    const manifestPath = path.join(config.assetsDir, 'assets-manifest.json');
    if (!fs.existsSync(manifestPath)) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/json').sendFile(manifestPath);
  });

  // Serve built game assets (/assets/* from ASSETS_DIR/assets)
  const builtAssetsSubdir = path.join(config.assetsDir, 'assets');
  if (fs.existsSync(builtAssetsSubdir)) {
    app.use(
      '/assets',
      express.static(builtAssetsSubdir, {
        fallthrough: true,
        setHeaders: setAssetHeaders,
      }),
    );
  }

  // Serve Vite static assets (/assets/* from STATIC_DIR/assets)
  const staticAssetsSubdir = path.join(config.staticDir, 'assets');
  if (fs.existsSync(staticAssetsSubdir)) {
    app.use(
      '/assets',
      express.static(staticAssetsSubdir, {
        fallthrough: true,
        setHeaders: setAssetHeaders,
      }),
    );
  }

  // Serve frontend HTML shells & static files
  if (fs.existsSync(config.staticDir)) {
    app.use(
      express.static(config.staticDir, {
        fallthrough: true,
        setHeaders: setStaticHeaders,
      }),
    );

    const indexHtml = path.join(config.staticDir, 'index.html');
    app.get(/^\/(?!api\/|assets\/).*$/, (req, res, next) => {
      if (!fs.existsSync(indexHtml)) {
        next();
        return;
      }
      // Do not serve SPA fallback for missing file extensions (e.g. .js/.css/.png)
      if (path.extname(req.path)) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  // Error handler (including malformed JSON bodies and oversized payloads)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status >= 500) {
      console.error('Unhandled server error:', err);
    }
    const message = status < 500 && err instanceof Error ? err.message : 'Internal server error';
    res.status(status).json({ error: message });
  });

  return {
    app,
    db,
    config,
    close: () => {
      db.close();
    },
  };
}
