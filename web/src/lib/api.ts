export type OriginType = 'from_zero' | 'full_unlock';

export type ModeKey =
  | 'survival_pool'
  | 'survival_day'
  | 'survival_night'
  | 'survival_fog'
  | 'survival_roof'
  | 'vasebreaker_endless'
  | 'izombie_endless';

export type ScoreUnit = 'flags' | 'streak';

export interface User {
  id: string;
  username: string;
  displayName: string;
  createdAt?: string;
}

export interface SaveRecord {
  id: string;
  userId?: string;
  name: string;
  originType: OriginType;
  revision: number;
  contentSha256?: string;
  savedAt: string;
  lastOpenedAt?: string | null;
  summaryMode: string | null;
  summaryProgress: Record<string, unknown> | null;
  records?: Partial<Record<ModeKey, number>>;
  createdAt?: string;
}

export interface SaveBackup {
  id: string;
  saveId?: string;
  revision: number;
  contentSha256?: string;
  savedAt: string;
  sizeBytes: number;
}

export interface NewRecordNotice {
  modeKey: ModeKey;
  score: number;
  unit: ScoreUnit;
  previousBestSubmitted: number;
}

export interface LeaderboardEntry {
  rank?: number;
  id?: number | string;
  userId?: string;
  username?: string;
  displayName?: string;
  saveId?: string | null;
  saveName?: string;
  saveNameSnapshot?: string;
  originType?: OriginType;
  originTypeSnapshot?: OriginType;
  modeKey: ModeKey;
  score: number;
  unit?: ScoreUnit;
  submittedAt: string;
}

export interface SubmittableRecord {
  saveId: string;
  saveName: string;
  originType: OriginType;
  modeKey: ModeKey;
  score: number;
  unit: ScoreUnit;
  bestSubmitted?: number;
  canSubmit?: boolean;
  currentBestSubmitted?: number;
  previousBestSubmitted?: number;
  alreadySubmitted?: boolean;
}

export interface BundleResponse {
  save: SaveRecord;
  files: Record<string, string>;
}

export interface PutBundleResult {
  unchanged: boolean;
  save: SaveRecord;
  newRecords: NewRecordNotice[];
}

export interface ConflictPayload {
  conflict: true;
  cloudSave: SaveRecord;
}

export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => '');

  if (!res.ok) {
    const msg =
      (payload && typeof payload === 'object' && 'error' in payload && typeof (payload as Record<string, unknown>).error === 'string'
        ? (payload as Record<string, string>).error
        : payload && typeof payload === 'object' && 'message' in payload && typeof (payload as Record<string, unknown>).message === 'string'
          ? (payload as Record<string, string>).message
          : `HTTP ${res.status}`);
    throw new ApiError(res.status, msg, payload);
  }

  return payload as T;
}

export const api = {
  register(body: {
    username: string;
    displayName: string;
    password: string;
    confirmPassword: string;
  }): Promise<{ user: User }> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(body: { username: string; password: string }): Promise<{ user: User }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  logout(): Promise<void> {
    return request('/api/auth/logout', { method: 'POST' });
  },

  me(): Promise<{ user: User | null }> {
    return request('/api/auth/me');
  },

  listSaves(): Promise<{ saves: SaveRecord[] }> {
    return request('/api/saves');
  },

  createSave(body: { name: string; originType: OriginType }): Promise<{ save: SaveRecord }> {
    return request('/api/saves', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  renameSave(saveId: string, name: string): Promise<{ save: SaveRecord }> {
    return request(`/api/saves/${encodeURIComponent(saveId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },

  deleteSave(saveId: string): Promise<{ ok: true }> {
    return request(`/api/saves/${encodeURIComponent(saveId)}`, {
      method: 'DELETE',
    });
  },

  getSaveBundle(saveId: string): Promise<BundleResponse> {
    return request(`/api/saves/${encodeURIComponent(saveId)}/bundle`);
  },

  putSaveBundle(
    saveId: string,
    body: {
      expectedRevision: number;
      lastActiveMode?: string | null;
      forceOverwrite?: boolean;
      files: Record<string, string>;
    },
    signal?: AbortSignal
  ): Promise<PutBundleResult> {
    return request(`/api/saves/${encodeURIComponent(saveId)}/bundle`, {
      method: 'PUT',
      body: JSON.stringify(body),
      signal,
    });
  },

  createConflictCopy(
    saveId: string,
    body: { lastActiveMode?: string | null; files: Record<string, string> }
  ): Promise<{ save: SaveRecord }> {
    return request(`/api/saves/${encodeURIComponent(saveId)}/conflict-copy`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  listBackups(saveId: string): Promise<{ backups: SaveBackup[] }> {
    return request(`/api/saves/${encodeURIComponent(saveId)}/backups`);
  },

  restoreBackup(saveId: string, backupId: string): Promise<{ save: SaveRecord }> {
    return request(
      `/api/saves/${encodeURIComponent(saveId)}/backups/${encodeURIComponent(backupId)}/restore`,
      { method: 'POST' }
    );
  },

  getLeaderboard(modeKey: ModeKey): Promise<{
    modeKey: ModeKey;
    unit: ScoreUnit;
    entries: LeaderboardEntry[];
  }> {
    return request(`/api/leaderboard?mode=${encodeURIComponent(modeKey)}`);
  },

  getMyLeaderboard(): Promise<{
    history: LeaderboardEntry[];
    submittable: SubmittableRecord[];
  }> {
    return request('/api/leaderboard/me');
  },

  submitLeaderboard(body: { saveId: string; modeKey: ModeKey }): Promise<{
    duplicate: boolean;
    rank: number | null;
    entry: LeaderboardEntry;
  }> {
    return request('/api/leaderboard/submit', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
