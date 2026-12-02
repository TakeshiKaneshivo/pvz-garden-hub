import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MAX_BUNDLE_RAW_BYTES, MAX_FILES_PER_BUNDLE } from './config.js';
import type { OriginType } from './db.js';

export type ModeKey =
  | 'survival_pool'
  | 'survival_day'
  | 'survival_night'
  | 'survival_fog'
  | 'survival_roof'
  | 'vasebreaker_endless'
  | 'izombie_endless';

export type ScoreUnit = 'flags' | 'streak';

export interface EndlessModeInfo {
  modeKey: ModeKey;
  gameMode: number;
  offset: number;
  unit: ScoreUnit;
}

export const ENDLESS_MODE_LIST: EndlessModeInfo[] = [
  { modeKey: 'survival_pool', gameMode: 13, offset: 0x0040, unit: 'flags' },
  { modeKey: 'survival_day', gameMode: 11, offset: 0x0038, unit: 'flags' },
  { modeKey: 'survival_night', gameMode: 12, offset: 0x003c, unit: 'flags' },
  { modeKey: 'survival_fog', gameMode: 14, offset: 0x0044, unit: 'flags' },
  { modeKey: 'survival_roof', gameMode: 15, offset: 0x0048, unit: 'flags' },
  { modeKey: 'vasebreaker_endless', gameMode: 60, offset: 0x00fc, unit: 'streak' },
  { modeKey: 'izombie_endless', gameMode: 70, offset: 0x0124, unit: 'streak' },
];

export const ENDLESS_MODES: Record<ModeKey, EndlessModeInfo> = Object.fromEntries(
  ENDLESS_MODE_LIST.map((info) => [info.modeKey, info]),
) as Record<ModeKey, EndlessModeInfo>;

export function isModeKey(value: string): value is ModeKey {
  return Object.prototype.hasOwnProperty.call(ENDLESS_MODES, value);
}

export const USER_DAT_VERSION = 12;
export const USER_DAT_MIN_SIZE = 886;
export const USERS_DAT_VERSION = 14;
export const USERS_DAT_MIN_SIZE = 8;
export const MAX_SANE_ENDLESS_SCORE = 100_000;

export const SAVE_FILENAME_RE = /^(users\.dat|user\d+\.dat|game\d+_\d+\.(v4|dat))$/;
const USER_DAT_FILE_RE = /^user\d+\.dat$/;
const GAME_V4_FILE_RE = /^game\d+_(\d+)\.v4$/;

const USER1_OFFSET_VERSION = 0x0000;
const USER1_OFFSET_LEVEL = 0x0004;
const USER1_OFFSET_COINS = 0x0008;
const USER1_OFFSET_FINISHED_ADVENTURE = 0x000c;
const USER1_OFFSET_PURCHASES = 0x01a0;
const USER1_OFFSET_PLAYTIME_ACTIVE = 0x02e0;
const USER1_OFFSET_PLAYTIME_INACTIVE = 0x02e4;
const USER1_OFFSET_UNLOCK_MINIGAMES = 0x0300;
const USER1_OFFSET_UNLOCK_PUZZLE = 0x0304;
const USER1_OFFSET_UNLOCK_SURVIVAL = 0x0318;
const USER1_OFFSET_HAS_SEEN_STINKY = 0x0324;
const USER1_OFFSET_HAS_SEEN_UPSELL = 0x0328;

// StoreItem indices for full_unlock preset
const FULL_UNLOCK_SINGLE_ITEMS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, // 9 Crazy Dave shop plants
  13, // Gold Watering Can
  16, 17, 18, 19, 20, // Phonograph, Gardening Glove, Mushroom Garden, Wheel Barrow, Stinky
  22, 23, // Pool Cleaner, Roof Cleaner
  25, // Aquarium Garden
  27, // Tree of Wisdom
  29, // Wall-nut First Aid
];

export interface SaveValidationResult {
  valid: boolean;
  error?: string;
  totalBytes: number;
}

export interface V4Progress {
  level: number;
  sun: number;
  currentWave: number;
  numWaves: number;
  survivalStage: number;
  nextSurvivalStageCounter: number;
  levelComplete: boolean;
  fadeOutCounter: number;
  challengeScore: number;
}

export interface SaveSummaryProgress {
  adventureLevel: number;
  finishedAdventure: number;
  coins: number;
  inProgress: boolean;
  gameMode?: number;
  sun?: number;
  currentWave?: number;
  numWaves?: number;
  survivalStage?: number;
  flagsCompleted?: number;
  streak?: number;
  bestEndless: Record<ModeKey, number>;
}

export interface SaveSummary {
  summaryMode: string;
  summaryProgress: SaveSummaryProgress;
}

/**
 * Generates clean initial binary save files (`users.dat` and `user1.dat`)
 * matching PvZ-Portable's ProfileMgr v14 and PlayerInfo v12 layouts.
 */
export function generateInitialSaveBundle(originType: OriginType): Record<string, Buffer> {
  const playerName = Buffer.from('Player', 'ascii');
  // users.dat: u32(14) | u16(count=1) | u16(nameLen=6) | "Player" | u32(useSeq=1) | u32(id=1)
  const usersDat = Buffer.alloc(4 + 2 + 2 + playerName.length + 4 + 4);
  let pos = 0;
  usersDat.writeUInt32LE(USERS_DAT_VERSION, pos);
  pos += 4;
  usersDat.writeUInt16LE(1, pos);
  pos += 2;
  usersDat.writeUInt16LE(playerName.length, pos);
  pos += 2;
  playerName.copy(usersDat, pos);
  pos += playerName.length;
  usersDat.writeUInt32LE(1, pos);
  pos += 4;
  usersDat.writeUInt32LE(1, pos);

  const user1Dat = Buffer.alloc(USER_DAT_MIN_SIZE, 0);
  user1Dat.writeUInt32LE(USER_DAT_VERSION, USER1_OFFSET_VERSION);
  user1Dat.writeInt32LE(1, USER1_OFFSET_LEVEL);

  if (originType === 'full_unlock') {
    user1Dat.writeInt32LE(1000, USER1_OFFSET_COINS); // 10,000 displayed coins
    user1Dat.writeUInt32LE(1, USER1_OFFSET_FINISHED_ADVENTURE);
    user1Dat.writeUInt32LE(1, USER1_OFFSET_UNLOCK_MINIGAMES);
    user1Dat.writeUInt32LE(1, USER1_OFFSET_UNLOCK_PUZZLE);
    user1Dat.writeUInt32LE(1, USER1_OFFSET_UNLOCK_SURVIVAL);
    user1Dat.writeUInt32LE(1, USER1_OFFSET_HAS_SEEN_STINKY);
    user1Dat.writeUInt32LE(1, USER1_OFFSET_HAS_SEEN_UPSELL);

    for (const item of FULL_UNLOCK_SINGLE_ITEMS) {
      user1Dat.writeUInt32LE(1, USER1_OFFSET_PURCHASES + item * 4);
    }
    // 10 seed slots (4 upgrades bought on top of base 6)
    user1Dat.writeUInt32LE(4, USER1_OFFSET_PURCHASES + 21 * 4);
  }

  return {
    'users.dat': usersDat,
    'user1.dat': user1Dat,
  };
}

/**
 * Validates uploaded or restored save files against strict filename allowlists,
 * bundle size/count caps, and binary version/minimum-length checks.
 */
export function validateSaveFiles(
  files: Record<string, Buffer>,
  limits: { maxFiles?: number; maxRawBytes?: number } = {},
): SaveValidationResult {
  const maxFiles = limits.maxFiles ?? MAX_FILES_PER_BUNDLE;
  const maxRawBytes = limits.maxRawBytes ?? MAX_BUNDLE_RAW_BYTES;

  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    return { valid: false, error: 'Files map must be an object', totalBytes: 0 };
  }

  const entries = Object.entries(files);
  if (entries.length === 0) {
    return { valid: false, error: 'Save bundle cannot be empty', totalBytes: 0 };
  }
  if (entries.length > maxFiles) {
    return { valid: false, error: `Too many files in save bundle (max ${maxFiles})`, totalBytes: 0 };
  }

  let totalBytes = 0;
  for (const [name, buf] of entries) {
    if (!SAVE_FILENAME_RE.test(name)) {
      return { valid: false, error: `Disallowed save filename: ${name}`, totalBytes: 0 };
    }
    if (!Buffer.isBuffer(buf)) {
      return { valid: false, error: `Invalid buffer for file: ${name}`, totalBytes: 0 };
    }
    totalBytes += buf.length;
    if (totalBytes > maxRawBytes) {
      return {
        valid: false,
        error: `Save bundle exceeds maximum raw size (${maxRawBytes} bytes)`,
        totalBytes,
      };
    }
  }

  const usersDat = files['users.dat'];
  if (!usersDat || usersDat.length < USERS_DAT_MIN_SIZE) {
    return { valid: false, error: 'Missing or truncated users.dat', totalBytes };
  }
  if (usersDat.readUInt32LE(0) !== USERS_DAT_VERSION) {
    return { valid: false, error: 'Unsupported users.dat version', totalBytes };
  }

  const user1Dat = files['user1.dat'];
  if (!user1Dat || user1Dat.length < USER_DAT_MIN_SIZE) {
    return { valid: false, error: 'Missing or truncated user1.dat', totalBytes };
  }
  if (user1Dat.readUInt32LE(USER1_OFFSET_VERSION) !== USER_DAT_VERSION) {
    return { valid: false, error: 'Unsupported user1.dat version', totalBytes };
  }

  try {
    parseEndlessRecords(user1Dat);
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid endless records in user1.dat',
      totalBytes,
    };
  }

  return { valid: true, totalBytes };
}

/**
 * Computes deterministic SHA-256 over sorted `(filename, bytes)`, masking out
 * playtime counters (`0x02E0..0x02E7`) in `user*.dat` so idling without
 * gameplay changes produces the same hash.
 */
export function computeNormalizedSaveHash(files: Record<string, Buffer>): string {
  const hash = crypto.createHash('sha256');
  const names = Object.keys(files).sort();

  for (const name of names) {
    const raw = files[name];
    let normalized = raw;

    if (USER_DAT_FILE_RE.test(name) && raw.length >= USER1_OFFSET_PLAYTIME_INACTIVE + 4) {
      normalized = Buffer.from(raw);
      normalized.fill(0, USER1_OFFSET_PLAYTIME_ACTIVE, USER1_OFFSET_PLAYTIME_INACTIVE + 4);
    }

    const nameBuf = Buffer.from(name, 'utf8');
    const header = Buffer.allocUnsafe(8);
    header.writeUInt32LE(nameBuf.length, 0);
    header.writeUInt32LE(normalized.length, 4);
    hash.update(header);
    hash.update(nameBuf);
    hash.update(normalized);
  }

  return hash.digest('hex');
}

/**
 * Reads the 7 endless mode personal-best records from `user1.dat`.
 * Throws if `user1.dat` is invalid or any record exceeds sanity bounds.
 */
export function parseEndlessRecords(user1Dat: Buffer): Record<ModeKey, number> {
  if (!Buffer.isBuffer(user1Dat) || user1Dat.length < USER_DAT_MIN_SIZE) {
    throw new Error('Invalid or truncated user1.dat');
  }
  if (user1Dat.readUInt32LE(USER1_OFFSET_VERSION) !== USER_DAT_VERSION) {
    throw new Error('Unsupported user1.dat version');
  }

  const records = {} as Record<ModeKey, number>;
  for (const info of ENDLESS_MODE_LIST) {
    const value = user1Dat.readUInt32LE(info.offset);
    if (value < 0 || value > MAX_SANE_ENDLESS_SCORE) {
      throw new RangeError(`Endless record out of sane bounds for ${info.modeKey}: ${value}`);
    }
    records[info.modeKey] = value;
  }
  return records;
}

const SAVE4_MAGIC = Buffer.from('PVZP_SAVE4\0\0', 'ascii');
const SAVE4_HEADER_SIZE = 24;
const SAVE4_VERSION = 1;
const SAVE4_CHUNK_VERSION = 1;
const SAVE4_CHUNK_BOARD_BASE = 1;
const SAVE4_CHUNK_CHALLENGE = 19;

const BOARD_FIELD_LEVEL = 26;
const BOARD_FIELD_SUN_MONEY = 30;
const BOARD_FIELD_NUM_WAVES = 31;
const BOARD_FIELD_CURRENT_WAVE = 37;
const BOARD_FIELD_LEVEL_COMPLETE = 54;
const BOARD_FIELD_BOARD_FADE_OUT_COUNTER = 55;
const BOARD_FIELD_NEXT_SURVIVAL_STAGE_COUNTER = 56;
const PORTABLE_FIELD_TAIL = 100;
const CHALLENGE_SURVIVAL_STAGE_OFFSET = 268;
const CHALLENGE_SCORE_OFFSET = 256;

const MAX_TLV_ENTRIES = 50_000;

interface TlvEntry {
  id: number;
  data: Buffer;
}

function readTlvEntries(buf: Buffer): TlvEntry[] | null {
  const entries: TlvEntry[] = [];
  let pos = 0;
  while (pos < buf.length) {
    if (entries.length >= MAX_TLV_ENTRIES) {
      return null;
    }
    if (pos + 8 > buf.length) {
      return null;
    }
    const id = buf.readUInt32LE(pos);
    const size = buf.readUInt32LE(pos + 4);
    pos += 8;
    if (size > buf.length - pos) {
      return null;
    }
    entries.push({ id, data: buf.subarray(pos, pos + size) });
    pos += size;
  }
  return entries;
}

function unwrapChunkField1Blob(chunkData: Buffer): Buffer | null {
  if (chunkData.length < 4) return null;
  const chunkVersion = chunkData.readUInt32LE(0);
  if (chunkVersion !== SAVE4_CHUNK_VERSION) return null;

  const fields = readTlvEntries(chunkData.subarray(4));
  if (!fields) return null;

  const field1 = fields.find((f) => f.id === 1);
  if (!field1 || field1.data.length < 4) return null;

  const blobSize = field1.data.readUInt32LE(0);
  if (blobSize > field1.data.length - 4) return null;
  return field1.data.subarray(4, 4 + blobSize);
}

/**
 * Safely parses a PvZ-Portable `.v4` mid-level save (`PVZP_SAVE4`) and extracts
 * level, sun, wave, and survival stage fields. Returns `null` on malformed input.
 */
export function parseV4Progress(buf: Buffer): V4Progress | null {
  if (!Buffer.isBuffer(buf) || buf.length < SAVE4_HEADER_SIZE) {
    return null;
  }
  if (!buf.subarray(0, 12).equals(SAVE4_MAGIC)) {
    return null;
  }

  const version = buf.readUInt32LE(12);
  if (version !== SAVE4_VERSION) {
    return null;
  }

  const payloadSize = buf.readUInt32LE(16);
  const payloadCrc = buf.readUInt32LE(20);
  if (payloadSize > buf.length - SAVE4_HEADER_SIZE) {
    return null;
  }

  const payload = buf.subarray(SAVE4_HEADER_SIZE, SAVE4_HEADER_SIZE + payloadSize);
  const actualCrc = zlib.crc32(payload) >>> 0;
  if (actualCrc !== payloadCrc) {
    return null;
  }

  const chunks = readTlvEntries(payload);
  if (!chunks) {
    return null;
  }

  let hasBase = false;
  const progress: V4Progress = {
    level: 1,
    sun: 0,
    currentWave: 0,
    numWaves: 0,
    survivalStage: 0,
    nextSurvivalStageCounter: 0,
    levelComplete: false,
    fadeOutCounter: -1,
    challengeScore: 0,
  };

  for (const chunk of chunks) {
    if (chunk.id === SAVE4_CHUNK_BOARD_BASE) {
      const blob = unwrapChunkField1Blob(chunk.data);
      if (!blob) return null;
      const fields = readTlvEntries(blob);
      if (!fields) return null;
      hasBase = true;
      for (const field of fields) {
        switch (field.id) {
          case BOARD_FIELD_LEVEL:
            if (field.data.length === 4) progress.level = field.data.readInt32LE(0);
            break;
          case BOARD_FIELD_SUN_MONEY:
            if (field.data.length === 4) progress.sun = field.data.readInt32LE(0);
            break;
          case BOARD_FIELD_NUM_WAVES:
            if (field.data.length === 4) progress.numWaves = field.data.readInt32LE(0);
            break;
          case BOARD_FIELD_CURRENT_WAVE:
            if (field.data.length === 4) progress.currentWave = field.data.readInt32LE(0);
            break;
          case BOARD_FIELD_LEVEL_COMPLETE:
            if (field.data.length >= 1) progress.levelComplete = field.data[0] !== 0;
            break;
          case BOARD_FIELD_BOARD_FADE_OUT_COUNTER:
            if (field.data.length === 4) progress.fadeOutCounter = field.data.readInt32LE(0);
            break;
          case BOARD_FIELD_NEXT_SURVIVAL_STAGE_COUNTER:
            if (field.data.length === 4) progress.nextSurvivalStageCounter = field.data.readInt32LE(0);
            break;
        }
      }
    } else if (chunk.id === SAVE4_CHUNK_CHALLENGE) {
      const blob = unwrapChunkField1Blob(chunk.data);
      if (!blob) continue;
      const fields = readTlvEntries(blob);
      if (!fields) continue;
      const tail = fields.find((f) => f.id === PORTABLE_FIELD_TAIL);
      if (tail && tail.data.length >= CHALLENGE_SURVIVAL_STAGE_OFFSET + 4) {
        progress.challengeScore = tail.data.readInt32LE(CHALLENGE_SCORE_OFFSET);
        progress.survivalStage = tail.data.readInt32LE(CHALLENGE_SURVIVAL_STAGE_OFFSET);
      }
    }
  }

  return hasBase ? progress : null;
}

function gameModeToSummaryMode(gameMode: number): string {
  if (gameMode === 0) return 'adventure';
  for (const info of ENDLESS_MODE_LIST) {
    if (info.gameMode === gameMode) return info.modeKey;
  }
  if (gameMode >= 1 && gameMode <= 10) return 'survival';
  if (gameMode >= 16 && gameMode <= 49) return 'minigame';
  if (gameMode >= 50 && gameMode <= 59) return 'vasebreaker';
  if (gameMode >= 61 && gameMode <= 69) return 'izombie';
  return 'custom';
}

function isSurvivalGameMode(gameMode: number): boolean {
  return gameMode >= 1 && gameMode <= 15;
}

/**
 * Summarizes the active/latest progress from a save bundle for Lobby cards.
 */
export function summarizeSaveProgress(
  files: Record<string, Buffer>,
  previousFiles?: Record<string, Buffer>,
  advisoryLastActiveMode?: string,
): SaveSummary {
  const user1 = files['user1.dat'];
  const adventureLevel = user1 && user1.length >= USER_DAT_MIN_SIZE ? user1.readInt32LE(USER1_OFFSET_LEVEL) : 1;
  const coins = user1 && user1.length >= USER_DAT_MIN_SIZE ? user1.readInt32LE(USER1_OFFSET_COINS) * 10 : 0;
  const finishedAdventure =
    user1 && user1.length >= USER_DAT_MIN_SIZE ? user1.readUInt32LE(USER1_OFFSET_FINISHED_ADVENTURE) : 0;

  let bestEndless: Record<ModeKey, number>;
  try {
    bestEndless = parseEndlessRecords(user1);
  } catch {
    bestEndless = {
      survival_pool: 0,
      survival_day: 0,
      survival_night: 0,
      survival_fog: 0,
      survival_roof: 0,
      vasebreaker_endless: 0,
      izombie_endless: 0,
    };
  }

  // Find candidate active .v4 files
  const v4Candidates: Array<{ name: string; gameMode: number; parsed: V4Progress; changed: boolean }> = [];
  for (const name of Object.keys(files).sort()) {
    const match = GAME_V4_FILE_RE.exec(name);
    if (!match) continue;
    const gameMode = Number(match[1]);
    if (!Number.isSafeInteger(gameMode)) continue;
    const parsed = parseV4Progress(files[name]);
    if (!parsed) continue;
    const prev = previousFiles?.[name];
    const changed = !prev || !prev.equals(files[name]);
    v4Candidates.push({ name, gameMode, parsed, changed });
  }

  if (v4Candidates.length > 0) {
    let chosen = v4Candidates.find(
      (c) => advisoryLastActiveMode && gameModeToSummaryMode(c.gameMode) === advisoryLastActiveMode,
    );
    if (!chosen) chosen = v4Candidates.find((c) => c.changed);
    if (!chosen) chosen = v4Candidates[0];

    const summaryMode = gameModeToSummaryMode(chosen.gameMode);
    const p = chosen.parsed;
    const summaryProgress: SaveSummaryProgress = {
      adventureLevel,
      finishedAdventure,
      coins,
      inProgress: true,
      gameMode: chosen.gameMode,
      sun: p.sun,
      currentWave: p.currentWave,
      numWaves: p.numWaves,
      survivalStage: p.survivalStage,
      bestEndless,
    };

    if (isSurvivalGameMode(chosen.gameMode)) {
      const waveFlags = p.currentWave > 0 ? Math.floor((p.currentWave - 1) / 10) : 0;
      summaryProgress.flagsCompleted = Math.max(0, p.survivalStage * 2 + waveFlags);
    } else if (chosen.gameMode === 60 || chosen.gameMode === 70) {
      summaryProgress.streak = Math.max(0, p.survivalStage);
    }

    return { summaryMode, summaryProgress };
  }

  // No active mid-level .v4; summarize from advisory mode or user1.dat state
  let summaryMode = advisoryLastActiveMode && advisoryLastActiveMode.trim() ? advisoryLastActiveMode.trim() : 'adventure';
  if (!advisoryLastActiveMode && previousFiles?.['user1.dat']) {
    try {
      const prevRecords = parseEndlessRecords(previousFiles['user1.dat']);
      const improved = ENDLESS_MODE_LIST.find((m) => bestEndless[m.modeKey] > prevRecords[m.modeKey]);
      if (improved) {
        summaryMode = improved.modeKey;
      }
    } catch {
      // ignore comparison failure
    }
  }

  return {
    summaryMode,
    summaryProgress: {
      adventureLevel,
      finishedAdventure,
      coins,
      inProgress: false,
      bestEndless,
    },
  };
}
