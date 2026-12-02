import path from 'node:path';

export interface ServerConfig {
  port: number;
  dataDir: string;
  staticDir: string;
  assetsDir: string;
  cookieSecure: boolean;
  maxSavesPerUser: number;
  maxBackupsPerSave: number;
  maxBundleRawBytes: number;
  maxFilesPerBundle: number;
  sessionTtlDays: number;
  sessionCookieName: string;
  defaultLang: 'zh' | 'en';
  authRateLimitMax: number;
  authRateLimitWindowMs: number;
}

function parsePort(raw: string | undefined, fallback = 3000): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseDefaultLang(raw: string | undefined): 'zh' | 'en' {
  return raw?.trim().toLowerCase() === 'zh' ? 'zh' : 'en';
}

export const PORT = parsePort(process.env.PORT, 3000);
export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const STATIC_DIR = path.resolve(process.env.STATIC_DIR || '../web/dist');
export const ASSETS_DIR = path.resolve(process.env.ASSETS_DIR || '../dist-assets');
export const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
export const DEFAULT_LANG: 'zh' | 'en' = parseDefaultLang(process.env.DEFAULT_LANG);

export const MAX_SAVES_PER_USER = 20;
export const MAX_BACKUPS_PER_SAVE = 10;
export const MAX_BUNDLE_RAW_BYTES = 16 * 1024 * 1024;
export const MAX_FILES_PER_BUNDLE = 32;
export const SESSION_TTL_DAYS = 30;
export const SESSION_COOKIE_NAME = 'pvz_hub_session';
export const AUTH_RATE_LIMIT_MAX = 60;
export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: overrides.port ?? parsePort(process.env.PORT, 3000),
    dataDir: path.resolve(overrides.dataDir ?? (process.env.DATA_DIR || './data')),
    staticDir: path.resolve(overrides.staticDir ?? (process.env.STATIC_DIR || '../web/dist')),
    assetsDir: path.resolve(overrides.assetsDir ?? (process.env.ASSETS_DIR || '../dist-assets')),
    cookieSecure: overrides.cookieSecure ?? process.env.COOKIE_SECURE === 'true',
    maxSavesPerUser: overrides.maxSavesPerUser ?? MAX_SAVES_PER_USER,
    maxBackupsPerSave: overrides.maxBackupsPerSave ?? MAX_BACKUPS_PER_SAVE,
    maxBundleRawBytes: overrides.maxBundleRawBytes ?? MAX_BUNDLE_RAW_BYTES,
    maxFilesPerBundle: overrides.maxFilesPerBundle ?? MAX_FILES_PER_BUNDLE,
    sessionTtlDays: overrides.sessionTtlDays ?? SESSION_TTL_DAYS,
    sessionCookieName: overrides.sessionCookieName ?? SESSION_COOKIE_NAME,
    defaultLang: overrides.defaultLang ?? parseDefaultLang(process.env.DEFAULT_LANG),
    authRateLimitMax:
      overrides.authRateLimitMax ?? parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, AUTH_RATE_LIMIT_MAX),
    authRateLimitWindowMs:
      overrides.authRateLimitWindowMs ??
      parsePositiveInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, AUTH_RATE_LIMIT_WINDOW_MS),
  };
}
