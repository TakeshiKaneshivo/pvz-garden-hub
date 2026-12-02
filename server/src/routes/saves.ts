import crypto from 'node:crypto';
import express, { Router } from 'express';
import type Database from 'better-sqlite3';
import { requireAuth } from '../auth.js';
import type { ServerConfig } from '../config.js';
import type { OriginType, SaveBackupRow, SaveRow } from '../db.js';
import {
  computeNormalizedSaveHash,
  ENDLESS_MODE_LIST,
  generateInitialSaveBundle,
  parseEndlessRecords,
  summarizeSaveProgress,
  validateSaveFiles,
  type ModeKey,
  type SaveSummaryProgress,
  type ScoreUnit,
} from '../pvz-binary.js';
import {
  deleteSaveDirectory,
  pruneSaveBackups,
  readBundleSnapshot,
  writeBundleSnapshot,
} from '../storage.js';

export interface SaveDto {
  id: string;
  name: string;
  originType: OriginType;
  revision: number;
  contentSha256: string;
  savedAt: string;
  lastOpenedAt: string | null;
  summaryMode: string;
  summaryProgress: SaveSummaryProgress;
  records: Record<ModeKey, number>;
  createdAt: string;
}

export interface SaveBackupDto {
  id: string;
  saveId: string;
  revision: number;
  contentSha256: string;
  savedAt: string;
  sizeBytes: number;
}

export interface NewRecordNotification {
  modeKey: ModeKey;
  score: number;
  unit: ScoreUnit;
  previousBestSubmitted: number;
}

export function toSaveDto(row: SaveRow): SaveDto {
  return {
    id: row.id,
    name: row.name,
    originType: row.origin_type,
    revision: row.revision,
    contentSha256: row.content_sha256,
    savedAt: row.saved_at,
    lastOpenedAt: row.last_opened_at,
    summaryMode: row.summary_mode,
    summaryProgress: JSON.parse(row.summary_progress_json) as SaveSummaryProgress,
    records: JSON.parse(row.records_json) as Record<ModeKey, number>,
    createdAt: row.created_at,
  };
}

function toBackupDto(row: SaveBackupRow): SaveBackupDto {
  return {
    id: row.id,
    saveId: row.save_id,
    revision: row.revision,
    contentSha256: row.content_sha256,
    savedAt: row.saved_at,
    sizeBytes: row.size_bytes,
  };
}

const MAX_SAVE_NAME_LENGTH = 48;
const ACTIVE_MODE_RE = /^[a-z0-9_-]{1,32}$/i;

function parseLastActiveMode(
  raw: unknown,
): { valid: true; value: string | undefined } | { valid: false } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: undefined };
  }
  if (typeof raw !== 'string' || !ACTIVE_MODE_RE.test(raw)) {
    return { valid: false };
  }
  return { valid: true, value: raw };
}

function decodeBase64FilesMap(
  raw: unknown,
  limits: { maxFiles: number; maxRawBytes: number },
): { files: Record<string, Buffer> } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'files must be a map of base64 strings' };
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > limits.maxFiles) {
    return { error: `Too many files in save bundle (max ${limits.maxFiles})` };
  }

  const normalizedEntries: Array<[string, string]> = [];
  let estimatedBytes = 0;
  for (const [key, val] of entries) {
    if (typeof val !== 'string') {
      return { error: 'files must be a map of base64 strings' };
    }
    const trimmed = val.trim();
    if (trimmed.length % 4 !== 0) {
      return { error: 'files must be a map of base64 strings' };
    }
    if (trimmed.length > 0 && !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
      return { error: 'files must be a map of base64 strings' };
    }
    const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
    const decodedSize = trimmed.length === 0 ? 0 : (trimmed.length / 4) * 3 - padding;
    estimatedBytes += decodedSize;
    if (estimatedBytes > limits.maxRawBytes) {
      return { error: `Save bundle exceeds maximum raw size (${limits.maxRawBytes} bytes)` };
    }
    normalizedEntries.push([key, trimmed]);
  }

  const out: Record<string, Buffer> = Object.create(null);
  for (const [key, trimmed] of normalizedEntries) {
    out[key] = Buffer.from(trimmed, 'base64');
  }
  return { files: out };
}

function encodeFilesMapBase64(files: Record<string, Buffer>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of Object.keys(files).sort()) {
    out[name] = files[name].toString('base64');
  }
  return out;
}

function formatConflictTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function buildConflictCopyName(originalName: string, now: Date): string {
  const suffix = ` (冲突副本 ${formatConflictTimestamp(now)})`;
  const maxBaseLen = Math.max(0, MAX_SAVE_NAME_LENGTH - suffix.length);
  let base = originalName.trim();
  if (base.length > maxBaseLen) {
    let truncated = '';
    for (const ch of base) {
      if (truncated.length + ch.length > maxBaseLen) break;
      truncated += ch;
    }
    base = truncated.trimEnd();
  }
  return `${base}${suffix}`.trim().slice(0, MAX_SAVE_NAME_LENGTH);
}

export function createSavesRouter(db: Database.Database, config: ServerConfig): Router {
  const router = Router();
  const bundleJsonParser = express.json({ limit: '24mb' });
  router.use(requireAuth);

  const getOwnedSave = (saveId: string, userId: string): SaveRow | undefined =>
    db.prepare('SELECT * FROM saves WHERE id = ? AND user_id = ?').get(saveId, userId) as SaveRow | undefined;

  const getSnapshotForSave = (save: SaveRow): Record<string, Buffer> | null => {
    const exactBackup = db
      .prepare('SELECT * FROM save_backups WHERE save_id = ? AND revision = ?')
      .get(save.id, save.revision) as SaveBackupRow | undefined;
    const backup =
      exactBackup ??
      (db
        .prepare('SELECT * FROM save_backups WHERE save_id = ? ORDER BY revision DESC LIMIT 1')
        .get(save.id) as SaveBackupRow | undefined);
    if (!backup) return null;
    try {
      return readBundleSnapshot(config.dataDir, backup.file_path);
    } catch {
      return null;
    }
  };

  router.get('/', (req, res) => {
    const user = req.user!;
    const rows = db
      .prepare(
        `SELECT * FROM saves
         WHERE user_id = ?
         ORDER BY saved_at DESC, id DESC`,
      )
      .all(user.id) as SaveRow[];
    res.status(200).json({ saves: rows.map(toSaveDto) });
  });

  router.post('/', (req, res) => {
    const user = req.user!;
    const body = req.body as Record<string, unknown> | undefined;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const originType = body?.originType;

    if (name.length < 1 || name.length > 48) {
      res.status(400).json({ error: 'Save name must be 1-48 characters' });
      return;
    }
    if (originType !== 'from_zero' && originType !== 'full_unlock') {
      res.status(400).json({ error: "originType must be 'from_zero' or 'full_unlock'" });
      return;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM saves WHERE user_id = ?')
      .get(user.id) as { cnt: number };
    if (countRow.cnt >= config.maxSavesPerUser) {
      res.status(400).json({ error: `Save limit reached (max ${config.maxSavesPerUser})` });
      return;
    }

    const saveId = crypto.randomUUID();
    const backupId = crypto.randomUUID();
    const now = new Date().toISOString();
    const revision = 1;

    const files = generateInitialSaveBundle(originType);
    const contentSha256 = computeNormalizedSaveHash(files);
    const records = parseEndlessRecords(files['user1.dat']);
    const { summaryMode, summaryProgress } = summarizeSaveProgress(files);

    const snapshot = writeBundleSnapshot(config.dataDir, user.id, saveId, revision, files);

    const createTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO saves (
           id, user_id, name, origin_type, revision, content_sha256,
           saved_at, last_opened_at, summary_mode, summary_progress_json,
           records_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        saveId,
        user.id,
        name,
        originType,
        revision,
        contentSha256,
        now,
        null,
        summaryMode,
        JSON.stringify(summaryProgress),
        JSON.stringify(records),
        now,
      );

      db.prepare(
        `INSERT INTO save_backups (
           id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(backupId, saveId, revision, contentSha256, now, snapshot.filePath, snapshot.sizeBytes);
    });
    createTx();

    const created = getOwnedSave(saveId, user.id)!;
    res.status(201).json({ save: toSaveDto(created) });
  });

  router.patch('/:id', (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 48) {
      res.status(400).json({ error: 'Save name must be 1-48 characters' });
      return;
    }

    db.prepare('UPDATE saves SET name = ? WHERE id = ? AND user_id = ?').run(name, saveId, user.id);
    const updated = getOwnedSave(saveId, user.id)!;
    res.status(200).json({ save: toSaveDto(updated) });
  });

  router.delete('/:id', (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    db.prepare('DELETE FROM saves WHERE id = ? AND user_id = ?').run(saveId, user.id);
    deleteSaveDirectory(config.dataDir, user.id, saveId);
    res.status(200).json({ ok: true });
  });

  router.get('/:id/bundle', (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const files = getSnapshotForSave(save);
    if (!files) {
      res.status(500).json({ error: 'Save snapshot missing on disk' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE saves SET last_opened_at = ? WHERE id = ? AND user_id = ?').run(now, saveId, user.id);

    const updated = getOwnedSave(saveId, user.id)!;
    res.status(200).json({
      save: toSaveDto(updated),
      files: encodeFilesMapBase64(files),
    });
  });

  router.put('/:id/bundle', bundleJsonParser, (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const forceOverwrite = body?.forceOverwrite === true;
    const expectedRevision = body?.expectedRevision;
    const parsedActiveMode = parseLastActiveMode(body?.lastActiveMode);
    if (!parsedActiveMode.valid) {
      res.status(400).json({ error: 'Invalid active mode' });
      return;
    }
    const lastActiveMode = parsedActiveMode.value;

    if (!forceOverwrite && (typeof expectedRevision !== 'number' || !Number.isInteger(expectedRevision))) {
      res.status(400).json({ error: 'expectedRevision must be an integer unless forceOverwrite is true' });
      return;
    }

    const decoded = decodeBase64FilesMap(body?.files, {
      maxFiles: config.maxFilesPerBundle,
      maxRawBytes: config.maxBundleRawBytes,
    });
    if ('error' in decoded) {
      res.status(400).json({ error: decoded.error });
      return;
    }
    const decodedFiles = decoded.files;

    const validation = validateSaveFiles(decodedFiles, {
      maxFiles: config.maxFilesPerBundle,
      maxRawBytes: config.maxBundleRawBytes,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const nextHash = computeNormalizedSaveHash(decodedFiles);
    if (nextHash === save.content_sha256) {
      res.status(200).json({
        unchanged: true,
        save: toSaveDto(save),
        newRecords: [],
      });
      return;
    }

    if (!forceOverwrite && expectedRevision !== save.revision) {
      res.status(409).json({
        conflict: true,
        cloudSave: toSaveDto(save),
      });
      return;
    }

    const previousFiles = getSnapshotForSave(save) ?? undefined;
    const records = parseEndlessRecords(decodedFiles['user1.dat']);
    const { summaryMode, summaryProgress } = summarizeSaveProgress(
      decodedFiles,
      previousFiles,
      lastActiveMode,
    );

    const newRevision = save.revision + 1;
    const now = new Date().toISOString();
    const backupId = crypto.randomUUID();
    const snapshot = writeBundleSnapshot(config.dataDir, user.id, saveId, newRevision, decodedFiles);

    const updateTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO save_backups (
           id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(backupId, saveId, newRevision, nextHash, now, snapshot.filePath, snapshot.sizeBytes);

      db.prepare(
        `UPDATE saves
         SET revision = ?,
             content_sha256 = ?,
             saved_at = ?,
             summary_mode = ?,
             summary_progress_json = ?,
             records_json = ?
         WHERE id = ? AND user_id = ?`,
      ).run(
        newRevision,
        nextHash,
        now,
        summaryMode,
        JSON.stringify(summaryProgress),
        JSON.stringify(records),
        saveId,
        user.id,
      );
    });
    updateTx();

    pruneSaveBackups(db, config.dataDir, saveId, config.maxBackupsPerSave);

    const bestRows = db
      .prepare(
        `SELECT mode_key, MAX(score) as max_score
         FROM leaderboard_submissions
         WHERE user_id = ?
         GROUP BY mode_key`,
      )
      .all(user.id) as Array<{ mode_key: string; max_score: number }>;

    const bestMap = new Map<string, number>();
    for (const row of bestRows) {
      bestMap.set(row.mode_key, row.max_score);
    }

    const newRecords: NewRecordNotification[] = [];
    for (const info of ENDLESS_MODE_LIST) {
      const score = records[info.modeKey];
      const previousBestSubmitted = bestMap.get(info.modeKey) ?? 0;
      if (score > 0 && score > previousBestSubmitted) {
        newRecords.push({
          modeKey: info.modeKey,
          score,
          unit: info.unit,
          previousBestSubmitted,
        });
      }
    }

    const updatedSave = getOwnedSave(saveId, user.id)!;
    res.status(200).json({
      unchanged: false,
      save: toSaveDto(updatedSave),
      newRecords,
    });
  });

  router.post('/:id/conflict-copy', bundleJsonParser, (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const sourceSave = getOwnedSave(saveId, user.id);
    if (!sourceSave) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM saves WHERE user_id = ?')
      .get(user.id) as { cnt: number };
    if (countRow.cnt >= config.maxSavesPerUser) {
      res.status(400).json({ error: `Save limit reached (max ${config.maxSavesPerUser})` });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const parsedActiveMode = parseLastActiveMode(body?.lastActiveMode);
    if (!parsedActiveMode.valid) {
      res.status(400).json({ error: 'Invalid active mode' });
      return;
    }
    const lastActiveMode = parsedActiveMode.value;
    const decoded = decodeBase64FilesMap(body?.files, {
      maxFiles: config.maxFilesPerBundle,
      maxRawBytes: config.maxBundleRawBytes,
    });
    if ('error' in decoded) {
      res.status(400).json({ error: decoded.error });
      return;
    }
    const decodedFiles = decoded.files;

    const validation = validateSaveFiles(decodedFiles, {
      maxFiles: config.maxFilesPerBundle,
      maxRawBytes: config.maxBundleRawBytes,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const newSaveId = crypto.randomUUID();
    const backupId = crypto.randomUUID();
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const revision = 1;
    const copyName = buildConflictCopyName(sourceSave.name, nowDate);
    const contentSha256 = computeNormalizedSaveHash(decodedFiles);
    const records = parseEndlessRecords(decodedFiles['user1.dat']);
    const { summaryMode, summaryProgress } = summarizeSaveProgress(decodedFiles, undefined, lastActiveMode);

    const snapshot = writeBundleSnapshot(config.dataDir, user.id, newSaveId, revision, decodedFiles);

    const insertTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO saves (
           id, user_id, name, origin_type, revision, content_sha256,
           saved_at, last_opened_at, summary_mode, summary_progress_json,
           records_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newSaveId,
        user.id,
        copyName,
        sourceSave.origin_type,
        revision,
        contentSha256,
        now,
        null,
        summaryMode,
        JSON.stringify(summaryProgress),
        JSON.stringify(records),
        now,
      );

      db.prepare(
        `INSERT INTO save_backups (
           id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(backupId, newSaveId, revision, contentSha256, now, snapshot.filePath, snapshot.sizeBytes);
    });
    insertTx();

    const created = getOwnedSave(newSaveId, user.id)!;
    res.status(201).json({ save: toSaveDto(created) });
  });

  router.get('/:id/backups', (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const backups = db
      .prepare(
        `SELECT id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
         FROM save_backups
         WHERE save_id = ?
         ORDER BY revision DESC`,
      )
      .all(saveId) as SaveBackupRow[];

    res.status(200).json({ backups: backups.map(toBackupDto) });
  });

  router.post('/:id/backups/:backupId/restore', (req, res) => {
    const user = req.user!;
    const saveId = String(req.params.id);
    const backupId = String(req.params.backupId);
    const save = getOwnedSave(saveId, user.id);
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    const backup = db
      .prepare('SELECT * FROM save_backups WHERE id = ? AND save_id = ?')
      .get(backupId, saveId) as SaveBackupRow | undefined;
    if (!backup) {
      res.status(404).json({ error: 'Backup not found' });
      return;
    }

    let restoredFiles: Record<string, Buffer>;
    try {
      restoredFiles = readBundleSnapshot(config.dataDir, backup.file_path);
    } catch {
      res.status(500).json({ error: 'Backup snapshot is missing or unreadable' });
      return;
    }

    const validation = validateSaveFiles(restoredFiles, {
      maxFiles: config.maxFilesPerBundle,
      maxRawBytes: config.maxBundleRawBytes,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const contentSha256 = computeNormalizedSaveHash(restoredFiles);
    const records = parseEndlessRecords(restoredFiles['user1.dat']);
    const { summaryMode, summaryProgress } = summarizeSaveProgress(restoredFiles);

    const newRevision = save.revision + 1;
    const now = new Date().toISOString();
    const newBackupId = crypto.randomUUID();
    const snapshot = writeBundleSnapshot(config.dataDir, user.id, saveId, newRevision, restoredFiles);

    const restoreTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO save_backups (
           id, save_id, revision, content_sha256, saved_at, file_path, size_bytes
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(newBackupId, saveId, newRevision, contentSha256, now, snapshot.filePath, snapshot.sizeBytes);

      db.prepare(
        `UPDATE saves
         SET revision = ?,
             content_sha256 = ?,
             saved_at = ?,
             summary_mode = ?,
             summary_progress_json = ?,
             records_json = ?
         WHERE id = ? AND user_id = ?`,
      ).run(
        newRevision,
        contentSha256,
        now,
        summaryMode,
        JSON.stringify(summaryProgress),
        JSON.stringify(records),
        saveId,
        user.id,
      );
    });
    restoreTx();

    pruneSaveBackups(db, config.dataDir, saveId, config.maxBackupsPerSave);

    const updatedSave = getOwnedSave(saveId, user.id)!;
    res.status(200).json({ save: toSaveDto(updatedSave) });
  });

  return router;
}
