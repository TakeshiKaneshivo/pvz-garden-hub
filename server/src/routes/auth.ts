import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import {
  clearSessionCookie,
  createSession,
  DUMMY_PASSWORD_HASH,
  hashPassword,
  setSessionCookie,
  toUserDto,
  verifyPassword,
} from '../auth.js';
import type { ServerConfig } from '../config.js';
import type { UserRow } from '../db.js';

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;
const MAX_PASSWORD_LENGTH = 128;

function createAuthRateLimiter(maxRequests: number, windowMs: number) {
  const hitsByIp = new Map<string, number[]>();
  let lastCleanup = Date.now();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - windowMs;

    if (now - lastCleanup >= windowMs || hitsByIp.size > 1000) {
      for (const [ipKey, timestamps] of hitsByIp) {
        const recent = timestamps.filter((ts) => ts > cutoff);
        if (recent.length === 0) {
          hitsByIp.delete(ipKey);
        } else {
          hitsByIp.set(ipKey, recent);
        }
      }
      lastCleanup = now;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = hitsByIp.get(ip);
    const recent = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'Too many requests, please try again later' });
      return;
    }

    recent.push(now);
    hitsByIp.set(ip, recent);
    next();
  };
}

export function createAuthRouter(db: Database.Database, config: ServerConfig): Router {
  const router = Router();
  const authRateLimiter = createAuthRateLimiter(config.authRateLimitMax, config.authRateLimitWindowMs);

  router.post('/register', authRateLimiter, async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!USERNAME_RE.test(username)) {
      res.status(400).json({ error: 'Username must be 3-24 characters of [a-zA-Z0-9_-]' });
      return;
    }
    if (displayName.length < 1 || displayName.length > 32) {
      res.status(400).json({ error: 'Display name must be 1-32 characters' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters' });
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({ error: 'Password must be at most 128 characters' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'Username already exists' });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const passwordHash = await hashPassword(password);

    try {
      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(id, username, displayName, passwordHash, createdAt);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'Username already exists' });
        return;
      }
      throw err;
    }

    const { rawToken } = createSession(db, id, config.sessionTtlDays);
    setSessionCookie(res, config, rawToken);

    res.status(201).json({
      user: {
        id,
        username,
        displayName,
        createdAt,
      },
    });
  });

  router.post('/login', authRateLimiter, async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required' });
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({ error: 'Password must be at most 128 characters' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, username, display_name, password_hash, created_at FROM users WHERE username = ?')
      .get(username) as UserRow | undefined;

    if (!userRow) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const passwordMatches = await verifyPassword(password, userRow.password_hash);
    if (!passwordMatches) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const { rawToken } = createSession(db, userRow.id, config.sessionTtlDays);
    setSessionCookie(res, config, rawToken);

    res.status(200).json({ user: toUserDto(userRow) });
  });

  router.post('/logout', (req, res) => {
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  router.get('/me', (req, res) => {
    res.status(200).json({ user: req.user ?? null });
  });

  return router;
}
