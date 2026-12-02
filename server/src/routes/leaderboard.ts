import { Router } from 'express';
import type Database from 'better-sqlite3';
import { requireAuth } from '../auth.js';
import type { LeaderboardSubmissionRow, OriginType, SaveRow } from '../db.js';
import { ENDLESS_MODE_LIST, ENDLESS_MODES, isModeKey, type ModeKey, type ScoreUnit } from '../pvz-binary.js';

export interface LeaderboardEntryDto {
  rank: number;
  id: number;
  userId: string;
  username: string;
  displayName: string;
  saveId: string | null;
  saveName: string;
  originType: OriginType;
  modeKey: ModeKey;
  score: number;
  unit: ScoreUnit;
  submittedAt: string;
}

export interface SubmissionHistoryDto {
  id: number;
  saveId: string | null;
  saveName: string;
  originType: OriginType;
  modeKey: ModeKey;
  unit: ScoreUnit;
  score: number;
  submittedAt: string;
}

export interface SubmittableRecordDto {
  saveId: string;
  saveName: string;
  originType: OriginType;
  modeKey: ModeKey;
  unit: ScoreUnit;
  score: number;
  bestSubmitted: number;
  canSubmit: boolean;
}

interface RankedQueryRow {
  rank: number;
  id: number;
  user_id: string;
  username: string;
  display_name: string;
  save_id: string | null;
  save_name_snapshot: string;
  origin_type_snapshot: OriginType;
  mode_key: ModeKey;
  score: number;
  submitted_at: string;
}

function getRankedEntriesForMode(db: Database.Database, modeKey: ModeKey, limit = 100): LeaderboardEntryDto[] {
  const unit = ENDLESS_MODES[modeKey].unit;
  const rows = db
    .prepare(
      `WITH ranked_user_best AS (
         SELECT
           ls.id,
           ls.user_id,
           u.username,
           u.display_name,
           ls.save_id,
           ls.save_name_snapshot,
           ls.origin_type_snapshot,
           ls.mode_key,
           ls.score,
           ls.submitted_at,
           ROW_NUMBER() OVER (
             PARTITION BY ls.user_id
             ORDER BY ls.score DESC, ls.submitted_at ASC, ls.id ASC
           ) AS user_rn
         FROM leaderboard_submissions ls
         JOIN users u ON u.id = ls.user_id
         WHERE ls.mode_key = ?
       )
       SELECT
         ROW_NUMBER() OVER (ORDER BY score DESC, submitted_at ASC, id ASC) AS rank,
         id,
         user_id,
         username,
         display_name,
         save_id,
         save_name_snapshot,
         origin_type_snapshot,
         mode_key,
         score,
         submitted_at
       FROM ranked_user_best
       WHERE user_rn = 1
       ORDER BY score DESC, submitted_at ASC, id ASC
       LIMIT ?`,
    )
    .all(modeKey, limit) as RankedQueryRow[];

  return rows.map((row) => ({
    rank: row.rank,
    id: row.id,
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    saveId: row.save_id,
    saveName: row.save_name_snapshot,
    originType: row.origin_type_snapshot,
    modeKey: row.mode_key,
    score: row.score,
    unit,
    submittedAt: row.submitted_at,
  }));
}

function getUserRankInMode(db: Database.Database, modeKey: ModeKey, userId: string): number | null {
  const row = db
    .prepare(
      `WITH ranked_user_best AS (
         SELECT
           ls.id,
           ls.user_id,
           ls.score,
           ls.submitted_at,
           ROW_NUMBER() OVER (
             PARTITION BY ls.user_id
             ORDER BY ls.score DESC, ls.submitted_at ASC, ls.id ASC
           ) AS user_rn
         FROM leaderboard_submissions ls
         WHERE ls.mode_key = ?
       ),
       global_ranks AS (
         SELECT
           user_id,
           ROW_NUMBER() OVER (ORDER BY score DESC, submitted_at ASC, id ASC) AS rank
         FROM ranked_user_best
         WHERE user_rn = 1
       )
       SELECT rank FROM global_ranks WHERE user_id = ?`,
    )
    .get(modeKey, userId) as { rank: number } | undefined;
  return row ? row.rank : null;
}

export function createLeaderboardRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const rawMode = typeof req.query.mode === 'string' && req.query.mode.length > 0 ? req.query.mode : 'survival_pool';
    if (!isModeKey(rawMode)) {
      res.status(400).json({ error: `Invalid leaderboard mode: ${rawMode}` });
      return;
    }

    const entries = getRankedEntriesForMode(db, rawMode);
    res.status(200).json({
      modeKey: rawMode,
      unit: ENDLESS_MODES[rawMode].unit,
      entries,
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    const user = req.user!;

    const historyRows = db
      .prepare(
        `SELECT id, user_id, save_id, save_name_snapshot, origin_type_snapshot, mode_key, score, submitted_at
         FROM leaderboard_submissions
         WHERE user_id = ?
         ORDER BY submitted_at DESC, id DESC`,
      )
      .all(user.id) as LeaderboardSubmissionRow[];

    const bestMap = new Map<ModeKey, number>();
    const submittedScoresByMode = new Map<ModeKey, Set<number>>();
    for (const row of historyRows) {
      if (isModeKey(row.mode_key)) {
        const prev = bestMap.get(row.mode_key) ?? 0;
        if (row.score > prev) {
          bestMap.set(row.mode_key, row.score);
        }
        let set = submittedScoresByMode.get(row.mode_key);
        if (!set) {
          set = new Set<number>();
          submittedScoresByMode.set(row.mode_key, set);
        }
        set.add(row.score);
      }
    }

    const history: SubmissionHistoryDto[] = historyRows
      .filter((row) => isModeKey(row.mode_key))
      .map((row) => {
        const modeKey = row.mode_key as ModeKey;
        return {
          id: row.id,
          saveId: row.save_id,
          saveName: row.save_name_snapshot,
          originType: row.origin_type_snapshot,
          modeKey,
          unit: ENDLESS_MODES[modeKey].unit,
          score: row.score,
          submittedAt: row.submitted_at,
        };
      });

    const saveRows = db
      .prepare('SELECT * FROM saves WHERE user_id = ? ORDER BY saved_at DESC, id DESC')
      .all(user.id) as SaveRow[];

    const submittable: SubmittableRecordDto[] = [];
    for (const save of saveRows) {
      const records = JSON.parse(save.records_json) as Record<ModeKey, number>;
      for (const info of ENDLESS_MODE_LIST) {
        const score = records[info.modeKey] ?? 0;
        if (score <= 0) continue;
        const bestSubmitted = bestMap.get(info.modeKey) ?? 0;
        const alreadySubmittedExact = submittedScoresByMode.get(info.modeKey)?.has(score) ?? false;
        submittable.push({
          saveId: save.id,
          saveName: save.name,
          originType: save.origin_type,
          modeKey: info.modeKey,
          unit: info.unit,
          score,
          bestSubmitted,
          canSubmit: !alreadySubmittedExact,
        });
      }
    }

    res.status(200).json({ history, submittable });
  });

  router.post('/submit', requireAuth, (req, res) => {
    const user = req.user!;
    const body = req.body as Record<string, unknown> | undefined;
    const saveId = typeof body?.saveId === 'string' ? body.saveId : '';
    const modeKey = typeof body?.modeKey === 'string' ? body.modeKey : '';

    if (!saveId || !isModeKey(modeKey)) {
      res.status(400).json({ error: 'Valid saveId and modeKey are required' });
      return;
    }

    const save = db
      .prepare('SELECT * FROM saves WHERE id = ? AND user_id = ?')
      .get(saveId, user.id) as SaveRow | undefined;
    if (!save) {
      res.status(404).json({ error: 'Save not found' });
      return;
    }

    // Authoritative score comes strictly from server-parsed save records, never client payload.
    const records = JSON.parse(save.records_json) as Record<ModeKey, number>;
    const score = records[modeKey] ?? 0;
    if (!Number.isInteger(score) || score <= 0) {
      res.status(400).json({ error: 'No positive endless record to submit for this mode' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, user_id, save_id, save_name_snapshot, origin_type_snapshot, mode_key, score, submitted_at
         FROM leaderboard_submissions
         WHERE user_id = ? AND mode_key = ? AND score = ?`,
      )
      .get(user.id, modeKey, score) as LeaderboardSubmissionRow | undefined;

    const unit = ENDLESS_MODES[modeKey].unit;
    if (existing) {
      const rank = getUserRankInMode(db, modeKey, user.id);
      res.status(200).json({
        duplicate: true,
        rank,
        entry: {
          id: existing.id,
          userId: existing.user_id,
          username: user.username,
          displayName: user.displayName,
          saveId: existing.save_id,
          saveName: existing.save_name_snapshot,
          originType: existing.origin_type_snapshot,
          modeKey,
          score: existing.score,
          unit,
          submittedAt: existing.submitted_at,
        },
      });
      return;
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO leaderboard_submissions (
           user_id, save_id, save_name_snapshot, origin_type_snapshot,
           mode_key, score, submitted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(user.id, save.id, save.name, save.origin_type, modeKey, score, now);

    const insertedId = Number(info.lastInsertRowid);
    const rank = getUserRankInMode(db, modeKey, user.id);

    res.status(200).json({
      duplicate: false,
      rank,
      entry: {
        id: insertedId,
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        saveId: save.id,
        saveName: save.name,
        originType: save.origin_type,
        modeKey,
        score,
        unit,
        submittedAt: now,
      },
    });
  });

  return router;
}
