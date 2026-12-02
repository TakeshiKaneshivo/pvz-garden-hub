import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type OriginType = 'from_zero' | 'full_unlock';

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  created_at: string;
}

export interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface SaveRow {
  id: string;
  user_id: string;
  name: string;
  origin_type: OriginType;
  revision: number;
  content_sha256: string;
  saved_at: string;
  last_opened_at: string | null;
  summary_mode: string;
  summary_progress_json: string;
  records_json: string;
  created_at: string;
}

export interface SaveBackupRow {
  id: string;
  save_id: string;
  revision: number;
  content_sha256: string;
  saved_at: string;
  file_path: string;
  size_bytes: number;
}

export interface LeaderboardSubmissionRow {
  id: number;
  user_id: string;
  save_id: string | null;
  save_name_snapshot: string;
  origin_type_snapshot: OriginType;
  mode_key: string;
  score: number;
  submitted_at: string;
}

export function openDatabase(dataDir: string): Database.Database {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'hub.sqlite');
  const db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saves (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      origin_type TEXT NOT NULL CHECK(origin_type IN ('from_zero','full_unlock')),
      revision INTEGER NOT NULL,
      content_sha256 TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      last_opened_at TEXT,
      summary_mode TEXT NOT NULL,
      summary_progress_json TEXT NOT NULL,
      records_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS save_backups (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL,
      content_sha256 TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      file_path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leaderboard_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      save_id TEXT REFERENCES saves(id) ON DELETE SET NULL,
      save_name_snapshot TEXT NOT NULL,
      origin_type_snapshot TEXT NOT NULL,
      mode_key TEXT NOT NULL,
      score INTEGER NOT NULL CHECK(score > 0),
      submitted_at TEXT NOT NULL,
      UNIQUE(user_id, mode_key, score)
    );

    CREATE INDEX IF NOT EXISTS idx_saves_user_saved
      ON saves(user_id, saved_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_leaderboard_mode_rank
      ON leaderboard_submissions(mode_key, score DESC, submitted_at ASC, id ASC);

    CREATE INDEX IF NOT EXISTS idx_sessions_user
      ON sessions(user_id);

    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);

    CREATE INDEX IF NOT EXISTS idx_backups_save_rev
      ON save_backups(save_id, revision DESC);
  `);

  return db;
}
