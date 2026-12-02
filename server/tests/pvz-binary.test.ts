import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  computeNormalizedSaveHash,
  ENDLESS_MODE_LIST,
  generateInitialSaveBundle,
  parseEndlessRecords,
  parseV4Progress,
  summarizeSaveProgress,
  USER_DAT_MIN_SIZE,
  validateSaveFiles,
} from '../src/pvz-binary.js';

function appendU32LE(value: number): Buffer {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32LE(value >>> 0, 0);
  return b;
}

function appendI32LE(value: number): Buffer {
  const b = Buffer.allocUnsafe(4);
  b.writeInt32LE(value, 0);
  return b;
}

function tlv(id: number, data: Buffer): Buffer {
  return Buffer.concat([appendU32LE(id), appendU32LE(data.length), data]);
}

function buildValidV4Save(opts: {
  level?: number;
  sun?: number;
  numWaves?: number;
  currentWave?: number;
  survivalStage?: number;
  challengeScore?: number;
}): Buffer {
  const boardFields = Buffer.concat([
    tlv(26, appendI32LE(opts.level ?? 1)),
    tlv(30, appendI32LE(opts.sun ?? 500)),
    tlv(31, appendI32LE(opts.numWaves ?? 20)),
    tlv(37, appendI32LE(opts.currentWave ?? 11)),
    tlv(54, Buffer.from([0])),
    tlv(55, appendI32LE(-1)),
    tlv(56, appendI32LE(0)),
  ]);
  const boardField1 = Buffer.concat([appendU32LE(boardFields.length), boardFields]);
  const boardChunkData = Buffer.concat([appendU32LE(1), tlv(1, boardField1)]);

  const challengeTail = Buffer.alloc(348, 0);
  challengeTail.writeInt32LE(opts.challengeScore ?? 0, 256);
  challengeTail.writeInt32LE(opts.survivalStage ?? 4, 268);
  const challengeInnerTlv = tlv(100, challengeTail);
  const challengeField1 = Buffer.concat([appendU32LE(challengeInnerTlv.length), challengeInnerTlv]);
  const challengeChunkData = Buffer.concat([appendU32LE(1), tlv(1, challengeField1)]);

  const payload = Buffer.concat([tlv(1, boardChunkData), tlv(19, challengeChunkData)]);
  const header = Buffer.alloc(24, 0);
  Buffer.from('PVZP_SAVE4\0\0', 'ascii').copy(header, 0);
  header.writeUInt32LE(1, 12);
  header.writeUInt32LE(payload.length, 16);
  header.writeUInt32LE(zlib.crc32(payload) >>> 0, 20);
  return Buffer.concat([header, payload]);
}

describe('pvz-binary', () => {
  it('generates clean from_zero initial bundle', () => {
    const bundle = generateInitialSaveBundle('from_zero');
    expect(Object.keys(bundle).sort()).toEqual(['user1.dat', 'users.dat']);

    const users = bundle['users.dat'];
    expect(users.length).toBe(22);
    expect(users.readUInt32LE(0)).toBe(14);
    expect(users.readUInt16LE(4)).toBe(1);
    expect(users.readUInt16LE(6)).toBe(6);
    expect(users.subarray(8, 14).toString('ascii')).toBe('Player');
    expect(users.readUInt32LE(14)).toBe(1);
    expect(users.readUInt32LE(18)).toBe(1);

    const user1 = bundle['user1.dat'];
    expect(user1.length).toBe(USER_DAT_MIN_SIZE);
    expect(user1.readUInt32LE(0)).toBe(12);
    expect(user1.readInt32LE(4)).toBe(1);
    expect(user1.readInt32LE(8)).toBe(0);
    expect(user1.readUInt32LE(12)).toBe(0);

    const records = parseEndlessRecords(user1);
    for (const info of ENDLESS_MODE_LIST) {
      expect(records[info.modeKey]).toBe(0);
    }
  });

  it('generates clean full_unlock initial bundle with zero records and zero achievements', () => {
    const bundle = generateInitialSaveBundle('full_unlock');
    const user1 = bundle['user1.dat'];

    expect(user1.length).toBe(USER_DAT_MIN_SIZE);
    expect(user1.readUInt32LE(0)).toBe(12);
    expect(user1.readInt32LE(4)).toBe(1);
    expect(user1.readInt32LE(8)).toBe(1000);
    expect(user1.readUInt32LE(12)).toBe(1);

    // Unlock flags
    expect(user1.readUInt32LE(0x0300)).toBe(1);
    expect(user1.readUInt32LE(0x0304)).toBe(1);
    expect(user1.readUInt32LE(0x0318)).toBe(1);
    expect(user1.readUInt32LE(0x0324)).toBe(1);
    expect(user1.readUInt32LE(0x0328)).toBe(1);

    // Purchases
    for (let i = 0; i <= 8; i++) {
      expect(user1.readUInt32LE(0x01a0 + i * 4)).toBe(1);
    }
    expect(user1.readUInt32LE(0x01a0 + 21 * 4)).toBe(4);
    expect(user1.readUInt32LE(0x01a0 + 22 * 4)).toBe(1);
    expect(user1.readUInt32LE(0x01a0 + 23 * 4)).toBe(1);
    expect(user1.readUInt32LE(0x01a0 + 29 * 4)).toBe(1);
    for (const item of [13, 16, 17, 18, 19, 20, 25, 27]) {
      expect(user1.readUInt32LE(0x01a0 + item * 4)).toBe(1);
    }

    // All 100 mChallengeRecords must be 0
    for (let i = 0; i < 100; i++) {
      expect(user1.readUInt32LE(0x0010 + i * 4)).toBe(0);
    }
    // All 20 mEarnedAchievements must be 0
    for (let i = 0; i < 20; i++) {
      expect(user1.readUInt16LE(0x0334 + i * 2)).toBe(0);
    }
  });

  it('parses all 7 endless mode offsets and enforces sanity bounds', () => {
    const bundle = generateInitialSaveBundle('from_zero');
    const user1 = Buffer.from(bundle['user1.dat']);

    user1.writeUInt32LE(12, 0x0038); // survival_day
    user1.writeUInt32LE(18, 0x003c); // survival_night
    user1.writeUInt32LE(42, 0x0040); // survival_pool
    user1.writeUInt32LE(7, 0x0044); // survival_fog
    user1.writeUInt32LE(25, 0x0048); // survival_roof
    user1.writeUInt32LE(15, 0x00fc); // vasebreaker_endless
    user1.writeUInt32LE(9, 0x0124); // izombie_endless

    expect(parseEndlessRecords(user1)).toEqual({
      survival_day: 12,
      survival_night: 18,
      survival_pool: 42,
      survival_fog: 7,
      survival_roof: 25,
      vasebreaker_endless: 15,
      izombie_endless: 9,
    });

    // Sanity cap > 100000 rejected
    const bad = Buffer.from(user1);
    bad.writeUInt32LE(100_001, 0x0040);
    expect(() => parseEndlessRecords(bad)).toThrow(/sane bounds/i);
  });

  it('masks playtime bytes 0x02E0..0x02E7 in computeNormalizedSaveHash', () => {
    const base = generateInitialSaveBundle('full_unlock');
    const idled = {
      'users.dat': Buffer.from(base['users.dat']),
      'user1.dat': Buffer.from(base['user1.dat']),
    };
    idled['user1.dat'].writeUInt32LE(123456, 0x02e0);
    idled['user1.dat'].writeUInt32LE(789012, 0x02e4);

    expect(computeNormalizedSaveHash(idled)).toBe(computeNormalizedSaveHash(base));

    const modified = {
      'users.dat': Buffer.from(base['users.dat']),
      'user1.dat': Buffer.from(base['user1.dat']),
    };
    modified['user1.dat'].writeInt32LE(1050, 0x0008); // coins changed
    expect(computeNormalizedSaveHash(modified)).not.toBe(computeNormalizedSaveHash(base));
  });

  it('validates save allowlist and rejects unsafe or invalid bundles', () => {
    const base = generateInitialSaveBundle('from_zero');
    expect(validateSaveFiles(base).valid).toBe(true);
    expect(
      validateSaveFiles({
        ...base,
        'game1_13.v4': buildValidV4Save({}),
        'game1_0.dat': Buffer.from([1, 2, 3]),
      }).valid,
    ).toBe(true);

    expect(validateSaveFiles({ ...base, 'registry.regemu': Buffer.from('abc') }).valid).toBe(false);
    expect(validateSaveFiles({ ...base, 'cache32/compiled/x': Buffer.from('abc') }).valid).toBe(false);
    expect(validateSaveFiles({ ...base, '../user1.dat': base['user1.dat'] }).valid).toBe(false);
    expect(validateSaveFiles({ 'users.dat': base['users.dat'] }).valid).toBe(false);

    const badVer = Buffer.from(base['user1.dat']);
    badVer.writeUInt32LE(11, 0);
    expect(validateSaveFiles({ 'users.dat': base['users.dat'], 'user1.dat': badVer }).valid).toBe(false);

    const tooMany: Record<string, Buffer> = { ...base };
    for (let i = 1; i <= 31; i++) {
      tooMany[`game1_${i}.v4`] = Buffer.from([1]);
    }
    expect(validateSaveFiles(tooMany).valid).toBe(false);
  });

  it('parses valid .v4 progress and gracefully returns null on malformed .v4', () => {
    const v4 = buildValidV4Save({
      level: 14,
      sun: 2450,
      numWaves: 20,
      currentWave: 15,
      survivalStage: 12,
      challengeScore: 0,
    });
    const parsed = parseV4Progress(v4);
    expect(parsed).toMatchObject({
      level: 14,
      sun: 2450,
      numWaves: 20,
      currentWave: 15,
      survivalStage: 12,
    });

    // Bad magic
    const badMagic = Buffer.from(v4);
    badMagic[0] = 0x58;
    expect(parseV4Progress(badMagic)).toBeNull();

    // Bad CRC
    const badCrc = Buffer.from(v4);
    badCrc[20] ^= 0xff;
    expect(parseV4Progress(badCrc)).toBeNull();

    // Truncated
    expect(parseV4Progress(v4.subarray(0, 15))).toBeNull();
    expect(parseV4Progress(v4.subarray(0, v4.length - 5))).toBeNull();
  });

  it('summarizes active .v4 progress for survival endless and vasebreaker endless', () => {
    const base = generateInitialSaveBundle('full_unlock');
    const withPoolV4 = {
      ...base,
      'game1_13.v4': buildValidV4Save({
        level: 1,
        sun: 3200,
        numWaves: 20,
        currentWave: 12,
        survivalStage: 7,
      }),
    };
    const poolSummary = summarizeSaveProgress(withPoolV4);
    expect(poolSummary.summaryMode).toBe('survival_pool');
    expect(poolSummary.summaryProgress.inProgress).toBe(true);
    expect(poolSummary.summaryProgress.sun).toBe(3200);
    // 7 stages * 2 + floor((12 - 1)/10) = 15 flags
    expect(poolSummary.summaryProgress.flagsCompleted).toBe(15);

    const withVbeV4 = {
      ...base,
      'game1_60.v4': buildValidV4Save({
        level: 1,
        sun: 0,
        numWaves: 1,
        currentWave: 1,
        survivalStage: 9,
      }),
    };
    const vbeSummary = summarizeSaveProgress(withVbeV4);
    expect(vbeSummary.summaryMode).toBe('vasebreaker_endless');
    expect(vbeSummary.summaryProgress.streak).toBe(9);
  });

  it('caps TLV entry count in .v4 parser and ignores non-safe-integer .v4 mode numbers', () => {
    // 50,001 zero-length TLV entries (id=0, size=0 => 8 bytes each)
    const entryCount = 50_001;
    const payload = Buffer.alloc(entryCount * 8, 0);
    const header = Buffer.alloc(24, 0);
    Buffer.from('PVZP_SAVE4\0\0', 'ascii').copy(header, 0);
    header.writeUInt32LE(1, 12);
    header.writeUInt32LE(payload.length, 16);
    header.writeUInt32LE(zlib.crc32(payload) >>> 0, 20);
    const hugeTlv = Buffer.concat([header, payload]);
    expect(parseV4Progress(hugeTlv)).toBeNull();

    // Huge mode number exceeding MAX_SAFE_INTEGER is safely skipped
    const base = generateInitialSaveBundle('from_zero');
    const summary = summarizeSaveProgress({
      ...base,
      [`game1_${'9'.repeat(400)}.v4`]: buildValidV4Save({ sun: 100 }),
    });
    expect(summary.summaryProgress.inProgress).toBe(false);
    expect(summary.summaryMode).toBe('adventure');
  });
});
