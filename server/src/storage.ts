import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type Database from 'better-sqlite3';
import type { SaveBackupRow } from './db.js';

export interface StoredSnapshotInfo {
  filePath: string;
  sizeBytes: number;
}

interface SerializedBundleJson {
  version: 1;
  files: Record<string, string>;
}

export function resolveSnapshotPath(dataDir: string, storedPath: string): string {
  const savesRoot = path.resolve(dataDir, 'saves');
  const resolved = path.isAbsolute(storedPath)
    ? path.resolve(storedPath)
    : path.resolve(savesRoot, ...storedPath.replace(/\\/g, '/').split('/'));
  if (!resolved.startsWith(savesRoot + path.sep)) {
    throw new Error('Snapshot path escapes saves root');
  }
  return resolved;
}

export function getSnapshotRelativePath(userId: string, saveId: string, revision: number): string {
  const revTag = String(revision).padStart(5, '0');
  return path.posix.join(userId, saveId, `rev-${revTag}.bundle.gz`);
}

export function getSnapshotFilePath(
  dataDir: string,
  userId: string,
  saveId: string,
  revision: number,
): string {
  return resolveSnapshotPath(dataDir, getSnapshotRelativePath(userId, saveId, revision));
}

export function writeBundleSnapshot(
  dataDir: string,
  userId: string,
  saveId: string,
  revision: number,
  files: Record<string, Buffer>,
): StoredSnapshotInfo {
  const relativePath = getSnapshotRelativePath(userId, saveId, revision);
  const targetPath = resolveSnapshotPath(dataDir, relativePath);
  const dirPath = path.dirname(targetPath);
  fs.mkdirSync(dirPath, { recursive: true });

  const encoded: SerializedBundleJson = {
    version: 1,
    files: Object.fromEntries(
      Object.keys(files)
        .sort()
        .map((name) => [name, files[name].toString('base64')]),
    ),
  };

  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(encoded), 'utf8'));
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'wx', 0o600);
    let written = 0;
    while (written < gz.length) {
      written += fs.writeSync(fd, gz, written, gz.length - written);
    }
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }

  return {
    filePath: relativePath,
    sizeBytes: gz.length,
  };
}

export function readBundleSnapshot(dataDir: string, storedFilePath: string): Record<string, Buffer> {
  const targetPath = resolveSnapshotPath(dataDir, storedFilePath);
  const gz = fs.readFileSync(targetPath);
  const raw = zlib.gunzipSync(gz).toString('utf8');
  const parsed = JSON.parse(raw) as SerializedBundleJson;
  if (!parsed || parsed.version !== 1 || typeof parsed.files !== 'object' || parsed.files === null) {
    throw new Error('Corrupted bundle snapshot');
  }
  const result: Record<string, Buffer> = {};
  for (const [name, b64] of Object.entries(parsed.files)) {
    result[name] = Buffer.from(b64, 'base64');
  }
  return result;
}

export function cleanupOrphanTmpFiles(dataDir: string): number {
  const savesRoot = path.join(dataDir, 'saves');
  if (!fs.existsSync(savesRoot)) return 0;

  let removed = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.tmp')) {
        try {
          fs.unlinkSync(fullPath);
          removed += 1;
        } catch {
          // ignore race
        }
      }
    }
  };
  walk(savesRoot);
  return removed;
}

export function pruneSaveBackups(
  db: Database.Database,
  dataDir: string,
  saveId: string,
  maxBackups: number,
): void {
  const backups = db
    .prepare(
      `SELECT id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
       FROM save_backups
       WHERE save_id = ?
       ORDER BY revision DESC`,
    )
    .all(saveId) as SaveBackupRow[];

  if (backups.length <= maxBackups) return;

  const toRemove = backups.slice(maxBackups);
  const deleteStmt = db.prepare('DELETE FROM save_backups WHERE id = ?');
  const removeTx = db.transaction((rows: SaveBackupRow[]) => {
    for (const row of rows) {
      deleteStmt.run(row.id);
    }
  });
  removeTx(toRemove);

  for (const row of toRemove) {
    try {
      const resolved = resolveSnapshotPath(dataDir, row.file_path);
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // ignore missing/unresolvable file during cleanup
    }
  }
}

export function deleteSaveDirectory(dataDir: string, userId: string, saveId: string): void {
  const savesRoot = path.resolve(dataDir, 'saves');
  const saveDir = path.resolve(savesRoot, userId, saveId);
  if (!saveDir.startsWith(savesRoot + path.sep)) {
    return;
  }
  try {
    fs.rmSync(saveDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}
