import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import type { ServerConfig } from './config.js';
import type { UserRow } from './db.js';

const scryptAsync = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
) => Promise<Buffer>;

// Precomputed dummy scrypt hash (16-byte hex salt + 64-byte hex derived key)
// used to equalize timing when login is attempted for a non-existent username.
export const DUMMY_PASSWORD_HASH = `${'0123456789abcdef'.repeat(2)}:${'0'.repeat(128)}`;

export interface UserDto {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: UserDto | null;
      sessionTokenHash?: string | null;
    }
  }
}

export function toUserDto(row: Pick<UserRow, 'id' | 'username' | 'display_name' | 'created_at'>): UserDto {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)).toString('hex');
  return `${salt}:${derived}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = await scryptAsync(password, salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

export function pruneExpiredSessions(db: Database.Database): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function createSession(
  db: Database.Database,
  userId: string,
  ttlDays: number,
): { rawToken: string; expiresAt: string } {
  pruneExpiredSessions(db);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());

  return { rawToken, expiresAt: expires.toISOString() };
}

export function setSessionCookie(res: Response, config: ServerConfig, rawToken: string): void {
  res.cookie(config.sessionCookieName, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: config.cookieSecure,
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: ServerConfig): void {
  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: config.cookieSecure,
  });
}

export function attachSessionMiddleware(db: Database.Database, config: ServerConfig) {
  const lookupStmt = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.created_at, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `);
  const deleteSessionStmt = db.prepare('DELETE FROM sessions WHERE token_hash = ?');

  return (req: Request, _res: Response, next: NextFunction) => {
    req.user = null;
    req.sessionTokenHash = null;

    const rawToken = req.cookies?.[config.sessionCookieName];
    if (typeof rawToken === 'string' && rawToken.length > 0) {
      const tokenHash = hashSessionToken(rawToken);
      const row = lookupStmt.get(tokenHash) as
        | (Pick<UserRow, 'id' | 'username' | 'display_name' | 'created_at'> & { expires_at: string })
        | undefined;

      if (row) {
        if (Date.parse(row.expires_at) > Date.now()) {
          req.user = toUserDto(row);
          req.sessionTokenHash = tokenHash;
        } else {
          deleteSessionStmt.run(tokenHash);
        }
      }
    }

    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}
