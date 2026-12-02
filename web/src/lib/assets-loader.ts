import { reactive } from 'vue';
import type { PvzAudioBridgeDiagnostics } from './audio-adapter';
import type { LangCode } from './prefs';

export interface AssetsManifest {
  bundleFormat: 'pvz-bundle-v1-le';
  glue: { url: string; size: number; sha256: string };
  wasm: { url: string; size: number; sha256: string; rawSize: number };
  pak: {
    parts: Array<{ url: string; size: number; sha256: string; offset: number; rawSize: number }>;
    size: number;
    rawSize: number;
    fileCount: number;
  };
  langs: {
    en: { url: string; size: number; rawSize: number; fileCount: number };
    zh: { url: string; size: number; rawSize: number; fileCount: number };
  };
  uiSprites: Record<string, string>;
}

export interface PvzEmscriptenFS {
  mkdir(path: string): void;
  mkdirTree(path: string): void;
  writeFile(path: string, data: Uint8Array, opts?: { canOwn?: boolean }): void;
  readFile(path: string): Uint8Array;
  readdir(path: string): string[];
  unlink(path: string): void;
  analyzePath(path: string): { exists: boolean };
  stat(path: string): { mode: number; size: number };
  isFile(mode: number): boolean;
}

export interface PvzModule {
  canvas: HTMLCanvasElement;
  noInitialRun?: boolean;
  FS: PvzEmscriptenFS;
  SDL3?: {
    audioContext?: AudioContext & { state: AudioContextState | 'interrupted' };
    audio_playback?: {
      scriptProcessorNode?: ScriptProcessorNode;
      __pvzAudioBridge?: PvzAudioBridgeDiagnostics;
    };
  };
  wasmSoftKeyboardState?: { active?: boolean };
  callMain(args: string[]): void;
  onRuntimeInitialized?: () => void;
  onAbort?: (reason: unknown) => void;
  onLevelSettled?: () => void;
  instantiateWasm?: (
    imports: WebAssembly.Imports,
    ready: (instance: WebAssembly.Instance) => void
  ) => Record<string, never>;
  _pvzOfficialModeEnable?: () => number;
  _pvzFullUnlockModeEnable?: () => number;
  _pvzCloudModeEnable?: () => number;
  _pvzAdapterSaveNow?: (willExit: number) => number;
  _pvzAdapterGetState?: (field: number) => number;
  _pvzSelectSeedSlot?: (slot: number) => number;
  _pvzSetVolume?: (musicPct: number, sfxPct: number) => number;
  _gardenSandboxEnable?: (level: number) => number;
  _gardenFusionEnable?: () => number;
  _gardenFusionActive?: () => number;
  _gardenSandboxMenu?: () => number;
  _gardenSandboxLevel?: (level: number) => number;
  _gardenState?: (field: number) => number;
  _gardenChange?: (field: number, value: number) => number;
  _gardenEditorAvailable?: () => number;
  _gardenEditorPlant?: (col: number, row: number, seed: number) => number;
  _gardenEditorRemove?: (col: number, row: number) => number;
  _gardenEditorFuse?: (col: number, row: number, seed: number) => number;
  _gardenEditorSpawnZombie?: (row: number, type: number, count: number) => number;
  _gardenEditorPlantState?: (col: number, row: number, field: number) => number;
  _gardenEditorPlantAttribute?: (col: number, row: number, field: number, value: number) => number;
  _gardenEditorZombieState?: (row: number, field: number) => number;
  _gardenEditorZombieAttribute?: (row: number, field: number, value: number) => number;
  _gardenEditorWave?: (action: number, value: number) => number;
}

declare global {
  interface Window {
    Module?: PvzModule;
    onGameExit?: () => void;
  }
}

let manifestPromise: Promise<AssetsManifest> | null = null;

export const uiSpriteUrls = reactive<{ logoZh: string; logoEn: string }>({
  logoZh: '',
  logoEn: '',
});

export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/') || /^https?:\/\//i.test(url)) return url;
  return '/' + url;
}

export async function loadAssetsManifest(): Promise<AssetsManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch('/assets-manifest.json', { cache: 'no-cache' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Failed to load /assets-manifest.json (HTTP ${res.status})`);
        }
        return (await res.json()) as AssetsManifest;
      })
      .catch((err) => {
        manifestPromise = null;
        throw err;
      });
  }
  return manifestPromise;
}

export function applyUiSpritesToRoot(sprites: Record<string, string>): void {
  if (!sprites) return;
  uiSpriteUrls.logoZh = sprites.LOGO_ZH ? resolveAssetUrl(sprites.LOGO_ZH) : '';
  uiSpriteUrls.logoEn = sprites.LOGO_EN ? resolveAssetUrl(sprites.LOGO_EN) : '';
  if (typeof document === 'undefined') return;
  const style = document.documentElement.style;
  const setUrl = (cssVar: string, key: string) => {
    const val = sprites[key];
    if (val) {
      style.setProperty(cssVar, `url("${resolveAssetUrl(val)}")`);
    }
  };
  const setMask = (cssVar: string, key: string) => {
    const val = sprites[key];
    style.setProperty(cssVar, val ? `url("${resolveAssetUrl(val)}")` : 'none');
  };

  setUrl('--pvz-yard', 'BACKGROUND');
  setUrl('--pvz-logo-zh', 'LOGO_ZH');
  setUrl('--pvz-logo-en', 'LOGO_EN');
  setUrl('--pvz-stone', 'STONE_BUTTON');
  setUrl('--pvz-stone-pressed', 'STONE_PRESSED');
  setUrl('--pvz-shovel', 'SHOVEL');
  setUrl('--pvz-trophy', 'TROPHY');
  setUrl('--pvz-loadbar-dirt', 'LOADBAR_DIRT');
  setUrl('--pvz-loadbar-grass', 'LOADBAR_GRASS');

  const corners = [
    ['tl', 'DIALOG_TOP_LEFT'],
    ['tm', 'DIALOG_TOP_MIDDLE'],
    ['tr', 'DIALOG_TOP_RIGHT'],
    ['cl', 'DIALOG_CENTER_LEFT'],
    ['cm', 'DIALOG_CENTER_MIDDLE'],
    ['cr', 'DIALOG_CENTER_RIGHT'],
    ['bl', 'DIALOG_BOTTOM_LEFT'],
    ['bm', 'DIALOG_BOTTOM_MIDDLE'],
    ['br', 'DIALOG_BOTTOM_RIGHT'],
  ] as const;

  for (const [slug, key] of corners) {
    setUrl(`--pvz-dialog-${slug}`, key);
    setMask(`--pvz-dialog-${slug}-mask`, `${key}_MASK`);
  }
}

export async function initThemeSprites(): Promise<AssetsManifest | null> {
  try {
    const manifest = await loadAssetsManifest();
    applyUiSpritesToRoot(manifest.uiSprites);
    return manifest;
  } catch {
    return null;
  }
}

export function unpackPvzBundleV1(buffer: ArrayBuffer): Map<string, Uint8Array> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  let offset = 0;

  const count = view.getUint32(offset, true);
  offset += 4;
  const out = new Map<string, Uint8Array>();

  for (let i = 0; i < count; i++) {
    const pathLen = view.getUint16(offset, true);
    offset += 2;
    const relPath = decoder.decode(bytes.subarray(offset, offset + pathLen));
    offset += pathLen;
    const dataLen = view.getUint32(offset, true);
    offset += 4;
    const data = bytes.subarray(offset, offset + dataLen);
    offset += dataLen;
    out.set(relPath, new Uint8Array(data));
  }

  return out;
}

async function fetchStream(url: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(resolveAssetUrl(url), { cache: 'force-cache', signal });
  if (!res.ok || !res.body) {
    throw new Error(`Failed to fetch game asset ${url} (HTTP ${res.status})`);
  }
  return res;
}

async function decompressedStream(
  url: string,
  onChunk: (byteLength: number) => void,
  signal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  const res = await fetchStream(url, signal);
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      onChunk(chunk.byteLength);
      controller.enqueue(chunk);
    },
  });
  return res.body!
    .pipeThrough(counter)
    .pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
}

async function loadPak(
  manifest: AssetsManifest,
  onChunk: (byteLength: number) => void
): Promise<Uint8Array> {
  const data = new Uint8Array(manifest.pak.rawSize);
  const parts = manifest.pak.parts.values();
  const controller = new AbortController();

  async function readNext(): Promise<void> {
    for (const part of parts) {
      const dest = data.subarray(part.offset, part.offset + part.rawSize);
      const stream = await decompressedStream(part.url, onChunk, controller.signal);
      const reader = stream.getReader();
      let written = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (written + value.length > dest.length) {
          throw new Error('Invalid PAK chunk size');
        }
        dest.set(value, written);
        written += value.length;
      }
      if (written !== dest.length) {
        throw new Error('Incomplete PAK chunk');
      }
    }
  }

  try {
    const concurrency = Math.min(4, manifest.pak.parts.length);
    await Promise.all(Array.from({ length: concurrency }, readNext));
    return data;
  } catch (err) {
    controller.abort();
    throw err;
  }
}

async function loadLangBundle(
  manifest: AssetsManifest,
  lang: LangCode,
  onChunk: (byteLength: number) => void
): Promise<Map<string, Uint8Array>> {
  const entry = manifest.langs[lang];
  if (!entry) {
    throw new Error(`Missing language bundle for '${lang}'`);
  }
  const stream = await decompressedStream(entry.url, onChunk);
  const buffer = await new Response(stream).arrayBuffer();
  return unpackPvzBundleV1(buffer);
}

function initializeEngine(
  manifest: AssetsManifest,
  canvas: HTMLCanvasElement,
  onChunk: (byteLength: number) => void,
  onAbortCallback?: (reason: unknown) => void
): Promise<PvzModule> {
  return new Promise((resolve, reject) => {
    const mod = {
      canvas,
      noInitialRun: true,
      onRuntimeInitialized: () => resolve(window.Module as PvzModule),
      onAbort: (reason: unknown) => {
        onAbortCallback?.(reason);
        reject(new Error(`Engine aborted: ${String(reason)}`));
      },
      instantiateWasm(
        imports: WebAssembly.Imports,
        ready: (instance: WebAssembly.Instance) => void
      ) {
        (async () => {
          const stream = await decompressedStream(manifest.wasm.url, onChunk);
          const resp = new Response(stream, { headers: { 'Content-Type': 'application/wasm' } });
          const { instance } = await WebAssembly.instantiateStreaming(resp, imports);
          ready(instance);
        })().catch(reject);
        return {};
      },
    } as unknown as PvzModule;
    window.Module = mod;

    const script = document.createElement('script');
    script.src = resolveAssetUrl(manifest.glue.url);
    script.onerror = () => reject(new Error('Failed to load engine glue script'));
    document.head.append(script);
  });
}

export interface LoadedEngineBundle {
  manifest: AssetsManifest;
  module: PvzModule;
  pak: Uint8Array;
  langFiles: Map<string, Uint8Array>;
}

export async function bootEngineAndAssets(options: {
  canvas: HTMLCanvasElement;
  lang: LangCode;
  onProgress: (percent: number) => void;
  onAbort?: (reason: unknown) => void;
}): Promise<LoadedEngineBundle> {
  if (
    typeof WebAssembly === 'undefined' ||
    typeof DecompressionStream === 'undefined' ||
    typeof WebAssembly.instantiateStreaming !== 'function'
  ) {
    throw new Error(
      options.lang === 'zh'
        ? '当前浏览器不支持 WebAssembly 或 DecompressionStream，请升级 Chrome / Edge / Firefox / Safari。'
        : 'Your browser lacks WebAssembly or DecompressionStream support. Please update Chrome, Edge, Firefox, or Safari.'
    );
  }

  const manifest = await loadAssetsManifest();
  applyUiSpritesToRoot(manifest.uiSprites);

  const langEntry = manifest.langs[options.lang];
  const expectedBytes = manifest.wasm.size + manifest.pak.size + langEntry.size;
  let received = 0;
  let lastPercent = -1;

  const reportProgress = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.floor(pct)));
    if (clamped > lastPercent) {
      lastPercent = clamped;
      options.onProgress(clamped);
    }
  };

  const yieldToMain = () =>
    new Promise<void>((resolve) => {
      if (typeof window !== 'undefined') {
        window.setTimeout(resolve, 0);
      } else {
        setTimeout(resolve, 0);
      }
    });

  const onChunk = (byteLength: number) => {
    received += byteLength;
    reportProgress((received / expectedBytes) * 92);
  };

  const [module, pak, langFiles] = await Promise.all([
    initializeEngine(manifest, options.canvas, onChunk, options.onAbort),
    loadPak(manifest, onChunk),
    loadLangBundle(manifest, options.lang, onChunk),
  ]);

  reportProgress(94);
  await yieldToMain();

  // Write PAK and language files into pure MEMFS in small chunks so UI interactions remain responsive
  const fs = module.FS;
  fs.writeFile('/main.pak', pak, { canOwn: true });
  reportProgress(96);
  await yieldToMain();

  const entries = Array.from(langFiles.entries());
  const totalEntries = entries.length || 1;
  const CHUNK_SIZE = 40;
  for (let i = 0; i < entries.length; i++) {
    const [relPath, bytes] = entries[i];
    const clean = relPath.replace(/^\/+/, '');
    const slash = clean.lastIndexOf('/');
    if (slash > 0) {
      fs.mkdirTree('/' + clean.slice(0, slash));
    }
    fs.writeFile('/' + clean, bytes, { canOwn: true });
    if ((i + 1) % CHUNK_SIZE === 0 && i + 1 < entries.length) {
      reportProgress(96 + ((i + 1) / totalEntries) * 3);
      await yieldToMain();
    }
  }

  reportProgress(100);

  return { manifest, module, pak, langFiles };
}
