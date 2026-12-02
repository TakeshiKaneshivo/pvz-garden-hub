import { reactive, watch } from 'vue';

export type LangCode = 'zh' | 'en';

export interface HubPreferences {
  lang: LangCode;
  musicVolume: number;
  sfxVolume: number;
}

const PREFS_KEY = 'pvz_hub_prefs_v1';
export const LANG_HINT_SEEN_KEY = 'pvz_hub_lang_hint_seen_v1';

function normalizeLang(value: unknown): LangCode {
  return value === 'en' ? 'en' : 'zh';
}

/** Build-time default language (VITE_DEFAULT_LANG), used when no stored prefs exist. */
const BUILD_DEFAULT_LANG: LangCode = normalizeLang(import.meta.env?.VITE_DEFAULT_LANG);

const DEFAULT_PREFS: HubPreferences = {
  lang: BUILD_DEFAULT_LANG,
  musicVolume: 80,
  sfxVolume: 80,
};

function clampVolume(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

interface StoredPrefs extends Partial<HubPreferences> {
  langExplicit?: boolean;
}

/**
 * Whether the current language was explicitly chosen by the user.
 * - No stored prefs record: false (server/build default may apply).
 * - Legacy stored record with `lang` but no `langExplicit`: treated as explicit.
 * - Only `setLanguage()` flips this to true at runtime.
 */
let langExplicit = false;

function loadInitialPrefs(): HubPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as StoredPrefs;
    const hasLang = parsed.lang === 'zh' || parsed.lang === 'en';
    if (typeof parsed.langExplicit === 'boolean') {
      langExplicit = parsed.langExplicit;
    } else {
      langExplicit = hasLang;
    }
    return {
      lang: hasLang ? normalizeLang(parsed.lang) : DEFAULT_PREFS.lang,
      musicVolume: clampVolume(parsed.musicVolume, DEFAULT_PREFS.musicVolume),
      sfxVolume: clampVolume(parsed.sfxVolume, DEFAULT_PREFS.sfxVolume),
    };
  } catch {
    langExplicit = false;
    return { ...DEFAULT_PREFS };
  }
}

export const prefs = reactive<HubPreferences>(loadInitialPrefs());

function persistPrefs(next: HubPreferences): void {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        lang: next.lang,
        langExplicit,
        musicVolume: clampVolume(next.musicVolume, DEFAULT_PREFS.musicVolume),
        sfxVolume: clampVolume(next.sfxVolume, DEFAULT_PREFS.sfxVolume),
      })
    );
  } catch {
    // Ignore private mode / quota errors
  }
}

watch(
  () => ({ ...prefs }),
  (next) => {
    persistPrefs(next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next.lang === 'zh' ? 'zh-CN' : 'en';
    }
  },
  { immediate: true, deep: true }
);

export function isLanguageExplicit(): boolean {
  return langExplicit;
}

export function setLanguage(lang: LangCode): void {
  const changed = !langExplicit || prefs.lang !== lang;
  langExplicit = true;
  prefs.lang = lang;
  // If lang value did not change the watcher will not fire; persist the explicit flag directly.
  if (changed) persistPrefs(prefs);
}

export function setVolumes(musicVolume: number, sfxVolume: number): void {
  prefs.musicVolume = clampVolume(musicVolume, prefs.musicVolume);
  prefs.sfxVolume = clampVolume(sfxVolume, prefs.sfxVolume);
}

let hydratePromise: Promise<void> | null = null;

/**
 * Fetch the server-wide default language (`GET /api/config`) and apply it
 * only if the user has not explicitly chosen a language. Never marks the
 * language as explicit. Returns a cached singleton Promise so pages can
 * safely await it before booting WASM without issuing duplicate requests.
 */
export function hydrateDefaultLanguageFromServer(): Promise<void> {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    if (langExplicit || typeof fetch !== 'function') return;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 3000)
        : null;
    try {
      const res = await fetch('/api/config', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { defaultLang?: unknown };
      if (data?.defaultLang !== 'zh' && data?.defaultLang !== 'en') return;
      if (langExplicit) return;
      prefs.lang = data.defaultLang;
    } catch {
      // Offline, timed out, or server unavailable: keep build-time / stored default
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
  })();
  return hydratePromise;
}

if (typeof window !== 'undefined' && typeof fetch === 'function') {
  void hydrateDefaultLanguageFromServer();
}
