import type { OriginType } from './api';

export const SAVE_FILE_RE = /^(users\.dat|user\d+\.dat|game\d+_\d+\.(v4|dat))$/;

const FULL_UNLOCK_ITEMS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, // 9 shop plants
  13, 16, 17, 18, 19, 20, 25, 27, // Zen Garden & Tree tools
  22, 23, 29, // Pool Cleaner, Roof Cleaner, Wall-nut First Aid
];

export function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk = 16384;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(out);
}

export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Generates clean users.dat ("Player") + user1.dat matching PvZ-Portable's
 * PlayerInfo v12 / ProfileMgr v14 binary layout (886-byte user1.dat).
 */
export function generateGuestSaveFiles(originType: OriginType): Record<string, Uint8Array> {
  // users.dat: u32(14) | u16(1) | u16(6) | "Player" | u32(1) | u32(1) = 22 bytes
  const nameBytes = new TextEncoder().encode('Player');
  const usersDat = new Uint8Array(4 + 2 + 2 + nameBytes.length + 4 + 4);
  const usersView = new DataView(usersDat.buffer);
  usersView.setUint32(0, 14, true);
  usersView.setUint16(4, 1, true);
  usersView.setUint16(6, nameBytes.length, true);
  usersDat.set(nameBytes, 8);
  usersView.setUint32(8 + nameBytes.length, 1, true); // useSeq
  usersView.setUint32(12 + nameBytes.length, 1, true); // mId

  // user1.dat (886 bytes)
  const user1Dat = new Uint8Array(886);
  const view = new DataView(user1Dat.buffer);
  view.setUint32(0x0000, 12, true); // version = 12
  view.setInt32(0x0004, 1, true); // mLevel = 1

  if (originType === 'full_unlock') {
    view.setInt32(0x0008, 1000, true); // mCoins (10,000 displayed)
    view.setUint32(0x000c, 1, true); // mFinishedAdventure = 1
    // mChallengeRecords[100] at 0x0010..0x019F remains all 0!
    // mPurchases[80] at 0x01A0..0x02DF
    for (const item of FULL_UNLOCK_ITEMS) {
      view.setUint32(0x01a0 + item * 4, 1, true);
    }
    view.setUint32(0x01a0 + 21 * 4, 4, true); // 10 seed slots
    view.setUint32(0x0300, 1, true); // mHasUnlockedMinigames
    view.setUint32(0x0304, 1, true); // mHasUnlockedPuzzleMode
    view.setUint32(0x0318, 1, true); // mHasUnlockedSurvivalMode
    view.setUint32(0x0324, 1, true); // mHasSeenStinky
    view.setUint32(0x0328, 1, true); // mHasSeenUpsell
    // mEarnedAchievements[20] remains all 0!
  }

  return {
    'users.dat': usersDat,
    'user1.dat': user1Dat,
  };
}

/**
 * Computes canonical SHA-256 over sorted (filename, bytes), zero-masking
 * playtime fields (0x02E0..0x02E7) in user*.dat so idle checks stay consistent
 * with server-side normalized hashing.
 */
export async function computeSaveSha256(files: Record<string, Uint8Array>): Promise<string> {
  const names = Object.keys(files).sort();
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  let total = 0;

  for (const name of names) {
    const raw = files[name];
    let normalized = raw;
    if (/^user\d+\.dat$/.test(name) && raw.length >= 0x02e8) {
      normalized = new Uint8Array(raw);
      normalized.fill(0, 0x02e0, 0x02e8);
    }
    const nameBytes = encoder.encode(name);
    const header = new Uint8Array(8);
    const hv = new DataView(header.buffer);
    hv.setUint32(0, nameBytes.length, true);
    hv.setUint32(4, normalized.length, true);
    parts.push(header, nameBytes, normalized);
    total += header.length + nameBytes.length + normalized.length;
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    combined.set(p, offset);
    offset += p.length;
  }

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', combined);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback FNV-1a 64-bit hex if crypto.subtle unavailable (non-HTTPS localhost IP)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < combined.length; i++) {
    h1 ^= combined[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= combined[i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function filesRecordToBase64(files: Record<string, Uint8Array>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, bytes] of Object.entries(files)) {
    if (SAVE_FILE_RE.test(name)) {
      out[name] = encodeBase64(bytes);
    }
  }
  return out;
}

export function filesBase64ToBytes(files: Record<string, string>): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [name, b64] of Object.entries(files)) {
    if (SAVE_FILE_RE.test(name)) {
      out[name] = decodeBase64(b64);
    }
  }
  return out;
}
