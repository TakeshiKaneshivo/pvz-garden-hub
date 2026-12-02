<template>
  <div ref="shellEl" class="player-shell">
    <!-- Persistent Guest Banner or Top Control Toolbar -->
    <div v-show="!toolbarCollapsed" ref="toolbarEl" class="player-toolbar">
      <div class="toolbar-left">
        <span v-if="isGuest" class="guest-pill">{{ msg.guestBanner }}</span>
        <template v-else>
          <span class="save-title-pill">{{ saveMeta?.name || '...' }}</span>
          <span class="pvz-badge" :class="syncBadgeClass">{{ syncBadgeLabel }}</span>
        </template>
      </div>

      <div class="toolbar-right">
        <button
          type="button"
          class="pvz-btn-slate sm pvz-icon-btn"
          :aria-label="msg.leaderboard"
          :title="msg.leaderboard"
          @click="leaderboardOpen = true"
        >
          <span class="pvz-sprite-icon trophy" aria-hidden="true"></span>
        </button>
        <button
          type="button"
          class="pvz-btn-slate sm pvz-icon-btn"
          :class="{ 'has-pending-dot': !isGuest && syncStatus === 'pending' }"
          :aria-label="msg.settings"
          :title="msg.settings"
          @click="openSettings"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
        </button>
        <button
          type="button"
          class="pvz-btn-slate sm pvz-icon-btn"
          :aria-label="msg.collapseToolbar"
          :title="msg.collapseToolbar"
          @click="toolbarCollapsed = true"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <polyline points="18 15 12 9 6 15" />
          </svg>
        </button>
      </div>
    </div>

    <!-- Floating Expand Toolbar Icon Button -->
    <button
      v-if="toolbarCollapsed"
      ref="toolbarExpandEl"
      type="button"
      class="toolbar-expand-fab"
      :class="{ 'has-pending': !isGuest && syncStatus === 'pending' }"
      :aria-label="msg.expandToolbar"
      :title="msg.expandToolbar"
      @click="toolbarCollapsed = false"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <!-- Dismissible Portrait Mobile Suggestion -->
    <div
      v-if="showPortraitBanner"
      ref="portraitBannerEl"
      class="portrait-banner"
      role="status"
    >
      <span>{{ msg.landscapeSuggestion }}</span>
      <div class="portrait-banner-actions">
        <button
          type="button"
          class="pvz-btn-gold sm"
          @click="fullscreenModalOpen = true"
        >
          📱 {{ howToFullscreenLabel }}
        </button>
        <button type="button" class="pvz-btn-slate sm" @click="portraitDismissed = true">
          {{ msg.dismiss }}
        </button>
      </div>
    </div>

    <!-- Exact Engine DOM Structure -->
    <main id="canvas-container" aria-label="Plants vs. Zombies">
      <div id="frame">
        <canvas
          id="canvas"
          ref="canvasEl"
          width="800"
          height="600"
          tabindex="0"
          aria-label="Plants vs. Zombies GOTY"
          @contextmenu.prevent
          @keydown="handleCanvasKeyDown"
          @pointerup="focusSoftKeyboard"
          @click="focusSoftKeyboard"
        ></canvas>
        <textarea
          id="pvz-soft-keyboard"
          ref="softKeyboardEl"
          tabindex="-1"
          aria-label="Player name input"
          rows="1"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="done"
        ></textarea>

        <!-- Loading Splash -->
        <div v-if="!engineReady && !fatalError" id="splash">
          <div class="splash-card pvz-glass-card">
            <div class="splash-brand">
              <img
                v-if="splashLogoUrl"
                :src="splashLogoUrl"
                :alt="msg.siteTitle"
                class="splash-logo-img"
              />
              <h1 :class="splashLogoUrl ? 'sr-only' : 'pvz-title splash-title'">
                {{ msg.siteTitle }}
              </h1>
            </div>
            <div class="splash-progress-wrap">
              <div
                class="splash-progress-track"
                role="progressbar"
                :aria-label="msg.loadingAssets"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="loadPercent"
              >
                <div
                  class="splash-progress-fill"
                  :class="{ 'is-starting': loadPercent >= 100 }"
                  :style="{ width: `${loadPercent}%` }"
                ></div>
                <img
                  src="/sunflower-icon.png"
                  alt=""
                  aria-hidden="true"
                  class="splash-sunflower-thumb"
                  :style="{ left: `${loadPercent}%` }"
                />
              </div>
              <div class="splash-status-row">
                <span class="splash-status-label">
                  {{ loadPercent < 100 ? msg.loadingAssets : msg.startingEngine }}
                </span>
                <span class="splash-status-pct">{{ loadPercent }}%</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Fatal Error Panel -->
        <div v-if="fatalError" id="panel" ref="panelEl">
          <PvzPanel class="dialog-box">
            <p role="status">{{ fatalError }}</p>
            <div class="dialog-btns">
              <button type="button" class="pvz-btn-leaf sm" @click="reloadPage">
                {{ msg.reloadPageBtn }}
              </button>
              <a href="/" class="pvz-btn-slate sm">{{ isGuest ? msg.backHome : msg.backLobby }}</a>
            </div>
          </PvzPanel>
        </div>
      </div>
    </main>

    <!-- Non-blocking Toast & New Record Prompts -->
    <div v-if="toastText || pendingNewRecords.length" ref="toastEl" class="player-toast-stack">
      <div v-if="toastText" class="player-toast" role="status">
        <span>{{ toastText }}</span>
        <button type="button" class="pvz-btn-slate sm" @click="toastText = ''">{{ msg.okBtn }}</button>
      </div>

      <div
        v-for="rec in pendingNewRecords"
        :key="rec.modeKey"
        class="player-toast record-toast"
        role="status"
      >
        <span>
          {{
            msg.newRecordToast
              .replace('{mode}', formatModeLabel(prefs.lang, rec.modeKey))
              .replace('{score}', String(rec.score))
              .replace('{unit}', formatUnitLabel(prefs.lang, rec.unit, true))
          }}
        </span>
        <div class="record-toast-btns">
          <button
            type="button"
            class="pvz-btn-leaf sm"
            :disabled="submittingRecordKey === rec.modeKey"
            @click="submitNewRecord(rec)"
          >
            {{ msg.confirmSubmitNow }}
          </button>
          <button type="button" class="pvz-btn-slate sm" @click="dismissNewRecord(rec.modeKey)">
            {{ exitAfterRecordPrompt ? msg.backLobby : msg.later }}
          </button>
        </div>
      </div>
    </div>

    <!-- 3-Way 409 Conflict Resolution Modal -->
    <div
      v-if="conflictState"
      ref="conflictModalEl"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.conflictTitle"
    >
      <PvzPanel class="pvz-modal-card">
        <h2 class="pvz-title" style="margin-bottom: 10px">{{ msg.conflictTitle }}</h2>
        <p>
          {{
            msg.conflictBody
              .replace('{rev}', String(conflictState.cloudSave.revision))
              .replace('{time}', formatLocalDateTime(conflictState.cloudSave.savedAt, prefs.lang))
          }}
        </p>
        <div v-if="conflictError" class="pvz-error-box" style="margin-bottom: 10px">
          {{ conflictError }}
        </div>
        <div class="conflict-actions">
          <button
            type="button"
            class="pvz-btn-slate"
            :disabled="conflictBusy"
            @click="resolveConflictKeepCloud"
          >
            {{ msg.conflictKeepCloud }}
          </button>
          <button
            type="button"
            class="pvz-btn-leaf"
            :disabled="conflictBusy"
            @click="resolveConflictOverwrite"
          >
            {{ msg.conflictOverwriteCloud }}
          </button>
          <button
            type="button"
            class="pvz-btn-slate"
            :disabled="conflictBusy"
            @click="resolveConflictKeepBoth"
          >
            {{ msg.conflictKeepBoth }}
          </button>
        </div>
      </PvzPanel>
    </div>

    <!-- Double Confirmation Modal (Save / Save & Exit / Guest Exit) -->
    <div
      v-if="confirmAction"
      ref="confirmModalEl"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="confirmModalTitle"
      @click.self="cancelConfirmModal"
    >
      <PvzPanel class="pvz-modal-card">
        <h2 class="pvz-title" style="margin-bottom: 10px">{{ confirmModalTitle }}</h2>
        <p>{{ confirmModalBody }}</p>
        <div class="confirm-modal-actions">
          <button type="button" class="pvz-btn-slate sm" @click="cancelConfirmModal">
            {{ msg.cancel }}
          </button>
          <button
            type="button"
            :class="confirmAction === 'guestExit' ? 'pvz-btn-danger sm' : 'pvz-btn-leaf sm'"
            :disabled="confirmAction !== 'guestExit' && savingNow"
            @click="executeConfirmAction"
          >
            {{ confirmModalBtn }}
          </button>
        </div>
      </PvzPanel>
    </div>

    <!-- Settings, Mobile Fullscreen & Leaderboard Modals -->
    <SettingsModal
      :open="settingsOpen"
      :is-in-game="true"
      :is-guest="isGuest"
      :engine-ready="engineReady"
      :saving-now="savingNow"
      :sync-status="syncStatus"
      :can-fullscreen="canFullscreen"
      :page-fullscreen="pageFullscreen"
      @close="closeSettings"
      @volume-change="onVolumeChange"
      @switch-lang-in-game="onSwitchLangInGame"
      @request-save="settingsOpen = false; confirmAction = 'save'"
      @request-save-exit="settingsOpen = false; confirmAction = 'saveAndExit'"
      @request-retry-sync="settingsOpen = false; void retryPendingUpload()"
      @request-exit-home="settingsOpen = false; handleGuestExit()"
      @toggle-fullscreen="onToggleFullscreen"
    />

    <MobileFullscreenModal
      :open="fullscreenModalOpen"
      :can-fullscreen="canFullscreen"
      :page-fullscreen="pageFullscreen"
      @close="fullscreenModalOpen = false"
      @toggle-fullscreen="onToggleFullscreen"
    />

    <LeaderboardView
      :open="leaderboardOpen"
      :user="currentUser"
      :is-in-game="true"
      @close="closeLeaderboard"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import PvzPanel from '../components/PvzPanel.vue';
import SettingsModal from '../components/SettingsModal.vue';
import LeaderboardView from '../components/LeaderboardView.vue';
import MobileFullscreenModal from '../components/MobileFullscreenModal.vue';
import {
  ApiError,
  api,
  type ConflictPayload,
  type ModeKey,
  type NewRecordNotice,
  type OriginType,
  type SaveRecord,
  type User,
} from '../lib/api';
import { bootEngineAndAssets, uiSpriteUrls, type PvzModule } from '../lib/assets-loader';
import { handleSeedShortcut } from '../lib/seed-shortcuts';
import {
  applyAudioVolumes,
  installAudioResumeListeners,
  installWebAudioGainHook,
  installWebAudioPlaybackShim,
} from '../lib/audio-adapter';
import {
  canUsePageFullscreen,
  isPageFullscreen,
  subscribeFullscreenChange,
  togglePageFullscreen,
} from '../lib/device-utils';
import {
  formatLocalDateTime,
  formatModeLabel,
  formatUnitLabel,
  t,
  translateApiError,
} from '../lib/i18n';
import {
  deletePendingSave,
  getPendingSave,
  putPendingSave,
} from '../lib/offline-db';
import {
  hydrateDefaultLanguageFromServer,
  prefs,
  setLanguage,
  type LangCode,
} from '../lib/prefs';
import {
  computeSaveSha256,
  filesBase64ToBytes,
  filesRecordToBase64,
  generateGuestSaveFiles,
  SAVE_FILE_RE,
} from '../lib/pvz-binary';
import {
  enableButtonTaps,
  stopOverlayPropagation,
} from '../lib/touch-utils';

const params = new URLSearchParams(location.search);
const isGuest = params.get('guest') === '1';
const guestPreset: OriginType = params.get('preset') === 'full_unlock' ? 'full_unlock' : 'from_zero';
const saveId = params.get('saveId') || '';
const usePending = params.get('usePending') === '1';

const shellEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const softKeyboardEl = ref<HTMLTextAreaElement | null>(null);
const toolbarEl = ref<HTMLElement | null>(null);
const toolbarExpandEl = ref<HTMLElement | null>(null);
const portraitBannerEl = ref<HTMLElement | null>(null);
const toastEl = ref<HTMLElement | null>(null);
const confirmModalEl = ref<HTMLElement | null>(null);
const conflictModalEl = ref<HTMLElement | null>(null);
const panelEl = ref<HTMLElement | null>(null);

const currentUser = ref<User | null>(null);
const saveMeta = ref<SaveRecord | null>(null);
const currentRevision = ref(0);
const syncStatus = ref<'synced' | 'syncing' | 'pending'>('synced');

const loadPercent = ref(0);
const engineReady = ref(false);
const fatalError = ref('');
const savingNow = ref(false);
const toastText = ref('');

const settingsOpen = ref(false);
const fullscreenModalOpen = ref(false);
const leaderboardOpen = ref(false);
const portraitDismissed = ref(false);
const isPortraitMobile = ref(false);
const toolbarCollapsed = ref(false);
const canFullscreen = ref(false);
const pageFullscreen = ref(isPageFullscreen());
const confirmAction = ref<null | 'save' | 'saveAndExit' | 'guestExit'>(null);

const pendingNewRecords = ref<NewRecordNotice[]>([]);
const submittingRecordKey = ref<ModeKey | null>(null);
const exitAfterRecordPrompt = ref(false);

const conflictState = ref<{
  cloudSave: SaveRecord;
  files: Record<string, string>;
  lastActiveMode: string | null;
  willExit: boolean;
} | null>(null);
const conflictBusy = ref(false);
const conflictError = ref('');

let engineModule: PvzModule | null = null;
let releaseLock: (() => void) | null = null;
let cleanupAudio: (() => void) | null = null;
const cleanups: Array<() => void> = [];
let toastTimer: number | null = null;
let exitingToLobby = false;

const msg = computed(() => t(prefs.lang));
const howToFullscreenLabel = computed(() => {
  const dict = msg.value as typeof msg.value & { howToFullscreenBtn?: string };
  return dict.howToFullscreenBtn ?? (prefs.lang === 'zh' ? '如何全屏' : 'How to Fullscreen');
});
const splashLogoUrl = computed(() => (prefs.lang === 'zh' ? uiSpriteUrls.logoZh : uiSpriteUrls.logoEn));
const showPortraitBanner = computed(() => isPortraitMobile.value && !portraitDismissed.value);

const confirmModalTitle = computed(() => {
  if (confirmAction.value === 'save') return msg.value.confirmSaveTitle;
  if (confirmAction.value === 'saveAndExit') return msg.value.confirmSaveExitTitle;
  return msg.value.confirmGuestExitTitle;
});

const confirmModalBody = computed(() => {
  const name = saveMeta.value?.name || '...';
  if (confirmAction.value === 'save') {
    return msg.value.confirmSaveBody.replace('{name}', name);
  }
  if (confirmAction.value === 'saveAndExit') {
    return msg.value.confirmSaveExitBody.replace('{name}', name);
  }
  return msg.value.exitConfirmGuest;
});

const confirmModalBtn = computed(() => {
  if (confirmAction.value === 'save') return msg.value.confirmSaveBtn;
  if (confirmAction.value === 'saveAndExit') return msg.value.confirmSaveExitBtn;
  return msg.value.confirmGuestExitBtn;
});

const syncBadgeClass = computed(() => {
  if (syncStatus.value === 'syncing') return 'sync-ing';
  if (syncStatus.value === 'pending') return 'sync-pending';
  return 'sync-ok';
});

const syncBadgeLabel = computed(() => {
  if (syncStatus.value === 'syncing') return msg.value.syncSyncing;
  if (syncStatus.value === 'pending') return msg.value.syncPending;
  return msg.value.syncSynced;
});

function showToast(text: string): void {
  toastText.value = text;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastText.value = '';
    toastTimer = null;
  }, 4500);
}

function updateViewportOrientation(): void {
  const portrait = window.innerHeight > window.innerWidth;
  const mobile = window.innerWidth < 768 || window.matchMedia('(any-pointer: coarse)').matches;
  isPortraitMobile.value = portrait && mobile;
}

function bindOverlayGuards(targetRef: Ref<HTMLElement | null>): void {
  watch(
    targetRef,
    (el, _prev, onCleanup) => {
      if (!el) return;
      const stopProp = stopOverlayPropagation(el);
      const stopTaps = enableButtonTaps(el);
      onCleanup(() => {
        stopProp();
        stopTaps();
      });
    },
    { flush: 'post' }
  );
}

bindOverlayGuards(toolbarEl);
bindOverlayGuards(toolbarExpandEl);
bindOverlayGuards(confirmModalEl);
bindOverlayGuards(conflictModalEl);
bindOverlayGuards(toastEl);
bindOverlayGuards(portraitBannerEl);
bindOverlayGuards(panelEl);

async function acquireSaveLock(userId: string, targetSaveId: string): Promise<() => void> {
  if (!navigator.locks) return () => {};
  return new Promise((resolve, reject) => {
    const waiting = new AbortController();
    const timeout = window.setTimeout(() => waiting.abort(), 1000);
    navigator.locks
      .request(`pvz-hub:save:${userId}:${targetSaveId}`, { signal: waiting.signal }, () => {
        window.clearTimeout(timeout);
        return new Promise<void>((release) => resolve(release));
      })
      .catch((err) => {
        window.clearTimeout(timeout);
        if (err && err.name === 'AbortError') {
          reject(
            new Error(
              prefs.lang === 'zh'
                ? '该存档已在另一个标签页中打开，请关闭另一个标签页后重试。'
                : 'This save is already open in another tab. Please close the other tab first.'
            )
          );
        } else {
          reject(err);
        }
      });
  });
}

function readMemfsSaveFiles(module: PvzModule): Record<string, Uint8Array> {
  const fs = module.FS;
  const result: Record<string, Uint8Array> = {};
  if (!fs.analyzePath('/saves/userdata').exists) return result;
  for (const name of fs.readdir('/saves/userdata')) {
    if (name === '.' || name === '..' || !SAVE_FILE_RE.test(name)) continue;
    const fullPath = `/saves/userdata/${name}`;
    try {
      const st = fs.stat(fullPath);
      if (fs.isFile(st.mode)) {
        result[name] = new Uint8Array(fs.readFile(fullPath));
      }
    } catch {
      // Skip unreadable entry
    }
  }
  return result;
}

function readLastActiveMode(module: PvzModule): string | null {
  if (typeof module._pvzAdapterGetState !== 'function') return null;
  const mode = module._pvzAdapterGetState(0);
  const scene = module._pvzAdapterGetState(1);
  if (scene === 1) return 'menu';
  switch (mode) {
    case 0:
      return 'adventure';
    case 11:
      return 'survival_day';
    case 12:
      return 'survival_night';
    case 13:
      return 'survival_pool';
    case 14:
      return 'survival_fog';
    case 15:
      return 'survival_roof';
    case 60:
      return 'vasebreaker_endless';
    case 70:
      return 'izombie_endless';
    default:
      if (mode >= 1 && mode <= 10) return 'survival';
      if (mode >= 16 && mode <= 49) return 'minigame';
      if (mode >= 50 && mode <= 59) return 'vasebreaker';
      if (mode >= 61 && mode <= 69) return 'izombie';
      return null;
  }
}

async function snapshotMemfsToOfflineDb(): Promise<void> {
  if (exitingToLobby || isGuest || !engineModule || !currentUser.value || !saveId) return;
  const bytesMap = readMemfsSaveFiles(engineModule);
  if (!bytesMap['users.dat'] || !bytesMap['user1.dat']) return;
  const sha = await computeSaveSha256(bytesMap);
  if (exitingToLobby) return;
  const syncedSha = saveMeta.value?.contentSha256;
  if (syncedSha && sha === syncedSha) {
    return;
  }
  const files = filesRecordToBase64(bytesMap);
  await putPendingSave({
    userId: currentUser.value.id,
    saveId,
    originType: saveMeta.value?.originType,
    expectedRevision: currentRevision.value,
    lastActiveMode: readLastActiveMode(engineModule),
    files,
    contentSha256: sha,
    updatedAt: new Date().toISOString(),
  });
  syncStatus.value = 'pending';
}

function handleVisibilityChange(): void {
  if (
    exitingToLobby ||
    document.visibilityState !== 'hidden' ||
    isGuest ||
    !engineReady.value ||
    !engineModule
  ) {
    return;
  }
  try {
    engineModule._pvzAdapterSaveNow?.(0);
  } catch {
    // Best effort
  }
  void snapshotMemfsToOfflineDb().catch(() => {});
}

function handleCanvasKeyDown(event: KeyboardEvent): void {
  if (
    !engineReady.value || fatalError.value || exitingToLobby ||
    settingsOpen.value || fullscreenModalOpen.value || leaderboardOpen.value ||
    confirmAction.value || conflictState.value
  ) {
    return;
  }
  handleSeedShortcut(event, engineModule);
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && confirmAction.value) {
    e.preventDefault();
    cancelConfirmModal();
  }
}

function handleWebGLFailure(msgText: string): void {
  fatalError.value = msgText;
}

onMounted(async () => {
  updateViewportOrientation();
  window.addEventListener('resize', updateViewportOrientation);
  window.addEventListener('keydown', handleGlobalKeyDown);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  canFullscreen.value = canUsePageFullscreen(shellEl.value);
  pageFullscreen.value = isPageFullscreen();
  cleanups.push(
    subscribeFullscreenChange((active) => {
      pageFullscreen.value = active;
    })
  );

  const canvas = canvasEl.value;
  if (!canvas) return;

  canvas.addEventListener('webglcontextcreationerror', () =>
    handleWebGLFailure(
      prefs.lang === 'zh'
        ? '浏览器无法创建 WebGL 上下文，请开启硬件加速后重试。'
        : 'WebGL context creation failed. Please enable hardware acceleration.'
    )
  );
  canvas.addEventListener('webglcontextlost', () =>
    handleWebGLFailure(
      prefs.lang === 'zh'
        ? '图形上下文已丢失，请刷新页面重新进入游戏。'
        : 'WebGL context was lost. Please reload to resume.'
    )
  );

  try {
    let initialFiles: Record<string, Uint8Array>;
    let originType: OriginType = guestPreset;

    if (!isGuest) {
      if (!saveId) {
        location.replace('/');
        return;
      }
      const meRes = await api.me();
      if (!meRes.user) {
        location.replace('/');
        return;
      }
      currentUser.value = meRes.user;
      releaseLock = await acquireSaveLock(meRes.user.id, saveId);

      const pending = usePending ? await getPendingSave(meRes.user.id, saveId).catch(() => undefined) : undefined;
      if (usePending && pending) {
        // Hydrate from local pending snapshot, also fetch cloud save metadata if online
        initialFiles = filesBase64ToBytes(pending.files);
        currentRevision.value = pending.expectedRevision;
        syncStatus.value = 'pending';
        try {
          const cloudRes = await api.getSaveBundle(saveId);
          saveMeta.value = cloudRes.save;
          originType = cloudRes.save.originType;
        } catch {
          originType = pending.originType || 'from_zero';
          saveMeta.value = {
            id: saveId,
            name: saveId,
            originType,
            revision: pending.expectedRevision,
            savedAt: pending.updatedAt,
            summaryMode: null,
            summaryProgress: null,
          };
        }
      } else {
        const bundle = await api.getSaveBundle(saveId);
        saveMeta.value = bundle.save;
        originType = bundle.save.originType;
        currentRevision.value = bundle.save.revision;
        initialFiles = filesBase64ToBytes(bundle.files);
        const existingPending = await getPendingSave(meRes.user.id, saveId).catch(() => undefined);
        syncStatus.value = existingPending ? 'pending' : 'synced';
      }
    } else {
      initialFiles = generateGuestSaveFiles(guestPreset);
      originType = guestPreset;
    }

    // Install iOS Safari audio hooks BEFORE callMain
    installWebAudioGainHook();
    installWebAudioPlaybackShim(() => engineModule);
    cleanupAudio = installAudioResumeListeners(() => engineModule);

    await hydrateDefaultLanguageFromServer();

    const { module } = await bootEngineAndAssets({
      canvas,
      lang: prefs.lang,
      onProgress: (pct) => {
        loadPercent.value = pct;
      },
      onAbort: (reason) => {
        fatalError.value =
          prefs.lang === 'zh'
            ? `游戏引擎已中止：${String(reason)}`
            : `Engine stopped: ${String(reason)}`;
      },
    });
    engineModule = module;

    // Pure MEMFS setup: NEVER mount IDBFS!
    const fs = module.FS;
    fs.mkdirTree('/saves/userdata');
    for (const [name, bytes] of Object.entries(initialFiles)) {
      if (SAVE_FILE_RE.test(name)) {
        fs.writeFile(`/saves/userdata/${name}`, bytes, { canOwn: true });
      }
    }

    if (!module._pvzOfficialModeEnable?.()) {
      throw new Error('Failed to enable official mode');
    }
    if (!isGuest && !module._pvzCloudModeEnable?.()) {
      throw new Error('Failed to enable cloud mode');
    }
    if (originType === 'full_unlock' && !module._pvzFullUnlockModeEnable?.()) {
      throw new Error('Failed to enable full-unlock mode');
    }

    window.onGameExit = async () => {
      if (!isGuest) {
        const ok = await saveNow(true);
        if (ok && pendingNewRecords.value.length === 0) {
          exitingToLobby = true;
          releaseLock?.();
          releaseLock = null;
          location.assign('/');
        }
      } else {
        fatalError.value =
          prefs.lang === 'zh' ? '游戏已结束（游客模式）。' : 'Game session ended (Guest Mode).';
      }
    };

    loadPercent.value = 100;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 160));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    if (
      !settingsOpen.value &&
      !fullscreenModalOpen.value &&
      !leaderboardOpen.value &&
      !confirmAction.value &&
      !conflictState.value
    ) {
      canvas.focus({ preventScroll: true });
    }
    applyAudioVolumes(module, prefs.musicVolume, prefs.sfxVolume);
    module.callMain([]);
    try {
      fs.unlink('/main.pak');
    } catch {
      // Already unlinked
    }

    applyAudioVolumes(module, prefs.musicVolume, prefs.sfxVolume);
    engineReady.value = true;
  } catch (err) {
    releaseLock?.();
    releaseLock = null;
    fatalError.value = translateApiError(err, prefs.lang, {
      zh: '游戏启动失败',
      en: 'Failed to start game',
    });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateViewportOrientation);
  window.removeEventListener('keydown', handleGlobalKeyDown);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  cleanupAudio?.();
  for (const fn of cleanups) fn();
  releaseLock?.();
});

function focusSoftKeyboard(): void {
  if (engineModule?.wasmSoftKeyboardState?.active) {
    softKeyboardEl.value?.focus({ preventScroll: true });
  }
}

function onVolumeChange(musicVolume: number, sfxVolume: number): void {
  applyAudioVolumes(engineModule, musicVolume, sfxVolume);
}

async function onSwitchLangInGame(lang: LangCode): Promise<void> {
  settingsOpen.value = false;
  if (isGuest) {
    setLanguage(lang);
    exitingToLobby = true;
    location.reload();
    return;
  }
  const ok = await saveNow(true);
  if (ok) {
    setLanguage(lang);
    if (pendingNewRecords.value.length === 0 && !conflictState.value) {
      exitingToLobby = true;
      releaseLock?.();
      releaseLock = null;
      location.assign('/');
    }
  }
}

function handleGuestExit(): void {
  confirmAction.value = 'guestExit';
}

function openSettings(): void {
  settingsOpen.value = true;
}

function closeSettings(): void {
  settingsOpen.value = false;
  canvasEl.value?.focus({ preventScroll: true });
}

function closeLeaderboard(): void {
  leaderboardOpen.value = false;
  canvasEl.value?.focus({ preventScroll: true });
}

watch(fullscreenModalOpen, (open) => {
  if (!open) {
    canvasEl.value?.focus({ preventScroll: true });
  }
});

async function onToggleFullscreen(): Promise<void> {
  const active = await togglePageFullscreen(shellEl.value);
  pageFullscreen.value = active;
  canvasEl.value?.focus({ preventScroll: true });
}

function cancelConfirmModal(): void {
  confirmAction.value = null;
  canvasEl.value?.focus({ preventScroll: true });
}

async function executeConfirmAction(): Promise<void> {
  const action = confirmAction.value;
  confirmAction.value = null;
  if (!action) return;
  if (action === 'guestExit') {
    exitingToLobby = true;
    location.assign('/');
    return;
  }
  await handleSaveClick(action === 'saveAndExit');
}

async function handleSaveClick(willExit: boolean): Promise<void> {
  const ok = await saveNow(willExit);
  if (ok && willExit && pendingNewRecords.value.length === 0 && !conflictState.value) {
    exitingToLobby = true;
    releaseLock?.();
    releaseLock = null;
    location.assign('/');
  }
}

async function saveNow(willExit: boolean): Promise<boolean> {
  if (isGuest || !engineModule || !currentUser.value || !saveId || savingNow.value) {
    return false;
  }

  savingNow.value = true;
  try {
    const rc = engineModule._pvzAdapterSaveNow?.(willExit ? 1 : 0) ?? 0;
    if (rc === 2) {
      showToast(msg.value.saveFadeoutToast);
      return false;
    }

    const bytesMap = readMemfsSaveFiles(engineModule);
    const sha = await computeSaveSha256(bytesMap);
    const files = filesRecordToBase64(bytesMap);
    const lastActiveMode = readLastActiveMode(engineModule);

    try {
      await putPendingSave({
        userId: currentUser.value.id,
        saveId,
        originType: saveMeta.value?.originType,
        expectedRevision: currentRevision.value,
        lastActiveMode,
        files,
        contentSha256: sha,
        updatedAt: new Date().toISOString(),
      });
    } catch (idbErr) {
      console.warn('Failed to write pending save to IndexedDB:', idbErr);
    }

    syncStatus.value = 'syncing';
    try {
      const res = await api.putSaveBundle(saveId, {
        expectedRevision: currentRevision.value,
        lastActiveMode,
        files,
      });

      await deletePendingSave(currentUser.value.id, saveId).catch(() => {});
      saveMeta.value = res.save;
      currentRevision.value = res.save.revision;
      syncStatus.value = 'synced';

      if (res.newRecords && res.newRecords.length > 0) {
        pendingNewRecords.value = res.newRecords;
        exitAfterRecordPrompt.value = willExit;
      } else if (!willExit) {
        showToast(res.unchanged ? msg.value.saveUnchangedToast : msg.value.saveSuccessToast);
      }
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const payload = err.payload as ConflictPayload;
        conflictError.value = '';
        conflictState.value = {
          cloudSave: payload.cloudSave,
          files,
          lastActiveMode,
          willExit,
        };
        syncStatus.value = 'pending';
        return false;
      }
      syncStatus.value = 'pending';
      if (
        err instanceof ApiError &&
        err.status !== 502 &&
        err.status !== 503 &&
        err.status !== 504
      ) {
        if (err.status === 401) {
          showToast(msg.value.saveSessionExpiredToast);
        } else {
          showToast(
            translateApiError(err, prefs.lang, {
              zh: '云端保存失败，请稍后重试。',
              en: 'Cloud save failed. Please try again.',
            })
          );
        }
      } else {
        showToast(msg.value.saveOfflineToast);
      }
      return false;
    }
  } finally {
    savingNow.value = false;
  }
}

async function retryPendingUpload(): Promise<void> {
  await handleSaveClick(false);
}

async function submitNewRecord(rec: NewRecordNotice): Promise<void> {
  if (!saveId) return;
  submittingRecordKey.value = rec.modeKey;
  try {
    const res = await api.submitLeaderboard({ saveId, modeKey: rec.modeKey });
    pendingNewRecords.value = pendingNewRecords.value.filter((r) => r.modeKey !== rec.modeKey);
    showToast(
      res.duplicate
        ? msg.value.submitDuplicate
        : msg.value.submitSuccessRank.replace('{rank}', String(res.rank ?? '?'))
    );
    if (exitAfterRecordPrompt.value && pendingNewRecords.value.length === 0) {
      exitingToLobby = true;
      releaseLock?.();
      releaseLock = null;
      location.assign('/');
    }
  } catch (err) {
    showToast(
      translateApiError(err, prefs.lang, {
        zh: '提交失败',
        en: 'Submit failed',
      })
    );
  } finally {
    submittingRecordKey.value = null;
  }
}

function dismissNewRecord(modeKey: ModeKey): void {
  pendingNewRecords.value = pendingNewRecords.value.filter((r) => r.modeKey !== modeKey);
  if (exitAfterRecordPrompt.value && pendingNewRecords.value.length === 0) {
    exitingToLobby = true;
    releaseLock?.();
    releaseLock = null;
    location.assign('/');
  }
}

async function resolveConflictKeepCloud(): Promise<void> {
  if (!conflictState.value || !currentUser.value) return;
  conflictBusy.value = true;
  conflictError.value = '';
  try {
    await deletePendingSave(currentUser.value.id, saveId).catch(() => {});
    const willExit = conflictState.value.willExit;
    conflictState.value = null;
    exitingToLobby = true;
    releaseLock?.();
    releaseLock = null;
    if (willExit) {
      location.assign('/');
    } else {
      location.replace(`/play.html?saveId=${encodeURIComponent(saveId)}`);
    }
  } finally {
    conflictBusy.value = false;
  }
}

async function resolveConflictOverwrite(): Promise<void> {
  if (!conflictState.value || !currentUser.value) return;
  conflictBusy.value = true;
  conflictError.value = '';
  try {
    const res = await api.putSaveBundle(saveId, {
      expectedRevision: conflictState.value.cloudSave.revision,
      lastActiveMode: conflictState.value.lastActiveMode,
      forceOverwrite: true,
      files: conflictState.value.files,
    });
    await deletePendingSave(currentUser.value.id, saveId).catch(() => {});
    saveMeta.value = res.save;
    currentRevision.value = res.save.revision;
    syncStatus.value = 'synced';
    const willExit = conflictState.value.willExit;
    conflictState.value = null;
    showToast(msg.value.conflictResolvedOverwrite);
    if (willExit) {
      exitingToLobby = true;
      releaseLock?.();
      releaseLock = null;
      location.assign('/');
    }
  } catch (err) {
    conflictError.value = translateApiError(err, prefs.lang, {
      zh: '覆盖失败',
      en: 'Overwrite failed',
    });
  } finally {
    conflictBusy.value = false;
  }
}

async function resolveConflictKeepBoth(): Promise<void> {
  if (!conflictState.value || !currentUser.value) return;
  conflictBusy.value = true;
  conflictError.value = '';
  try {
    const res = await api.createConflictCopy(saveId, {
      lastActiveMode: conflictState.value.lastActiveMode,
      files: conflictState.value.files,
    });
    await deletePendingSave(currentUser.value.id, saveId).catch(() => {});
    const willExit = conflictState.value.willExit;
    conflictState.value = null;
    showToast(msg.value.conflictResolvedCopy.replace('{name}', res.save.name));
    exitingToLobby = true;
    releaseLock?.();
    releaseLock = null;
    if (willExit) {
      location.assign('/');
    } else {
      // Switch active player to the newly created conflict copy so continued play doesn't collide
      location.replace(`/play.html?saveId=${encodeURIComponent(res.save.id)}`);
    }
  } catch (err) {
    conflictError.value = translateApiError(err, prefs.lang, {
      zh: '创建冲突副本失败',
      en: 'Failed to create conflict copy',
    });
  } finally {
    conflictBusy.value = false;
  }
}

function reloadPage(): void {
  exitingToLobby = true;
  location.reload();
}
</script>

<style scoped>
.guest-pill {
  padding: 5px 10px;
  border-radius: 6px;
  background: rgba(138, 78, 22, 0.92);
  border: 1px solid #f0b35e;
  color: #fff3d2;
  font-size: 13px;
  font-weight: 700;
}

.save-title-pill {
  font-weight: 700;
  color: #ffe09a;
  font-size: 14px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player-toast-stack {
  position: fixed;
  left: 50%;
  bottom: max(16px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  z-index: 80;
  width: min(560px, 94vw);
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.player-toast {
  pointer-events: auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(34, 29, 22, 0.96);
  border: 1px solid #caa86a;
  color: #fff3d0;
  font-size: 14px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
}

.record-toast {
  border-color: #a6db6c;
  background: rgba(33, 52, 26, 0.96);
}

.record-toast-btns {
  display: flex;
  gap: 8px;
}

.conflict-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.confirm-modal-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}
</style>
