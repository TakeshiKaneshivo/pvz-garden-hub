<template>
  <div ref="shellEl" class="player-shell">
    <!-- Sandbox Toolbar -->
    <div v-show="!toolbarCollapsed" ref="toolbarEl" class="player-toolbar">
      <div class="toolbar-left">
        <span class="sandbox-pill">{{ msg.sandboxTitle }}</span>
      </div>

      <div class="toolbar-right">
        <button
          type="button"
          class="pvz-btn-leaf sm pvz-icon-btn"
          :disabled="!engineReady"
          :aria-label="msg.sandboxPanelBtn"
          :title="msg.sandboxPanelBtn"
          @click="openSandboxTools"
        >
          <span class="pvz-sprite-icon shovel" aria-hidden="true"></span>
        </button>

        <button
          type="button"
          class="pvz-btn-slate sm pvz-icon-btn"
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

    <main id="canvas-container" aria-label="Plants vs. Zombies Sandbox">
      <div id="frame">
        <canvas
          id="canvas"
          ref="canvasEl"
          width="800"
          height="600"
          tabindex="0"
          aria-label="Plants vs. Zombies Sandbox"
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
              <span class="sandbox-splash-badge">{{ msg.sandboxTitle }}</span>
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

        <div v-if="fatalError" id="panel" ref="panelEl">
          <PvzPanel class="dialog-box">
            <p role="status">{{ fatalError }}</p>
            <div class="dialog-btns">
              <button type="button" class="pvz-btn-leaf sm" @click="reloadPage">
                {{ msg.reloadPageBtn }}
              </button>
              <a href="/" class="pvz-btn-slate sm">{{ msg.backHome }}</a>
            </div>
          </PvzPanel>
        </div>
      </div>
    </main>

    <!-- Sandbox Controls Modal -->
    <div
      v-if="toolsOpen"
      ref="toolsModalEl"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.sandboxPanelBtn"
      @click.self="closeSandboxTools"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.sandboxPanelBtn }}</h2>
          <CloseIconButton :label="msg.close" @click="closeSandboxTools" />
        </div>

        <div class="pvz-info-box" style="margin-bottom: 10px">{{ msg.sandboxNote }}</div>

        <!-- Level Jump (available in Main Menu or anywhere via prompt) -->
        <div class="sandbox-section">
          <label class="pvz-label" for="sb-level">{{ msg.sandboxLevelJump }}</label>
          <div class="sandbox-row">
            <select id="sb-level" v-model.number="selectedLevel" class="pvz-select">
              <option v-for="lvl in 50" :key="lvl" :value="lvl">
                {{ formatAdventureStage(lvl) }}
              </option>
            </select>
            <button type="button" class="pvz-btn-leaf sm" @click="jumpToLevel">
              {{ msg.sandboxJumpBtn }}
            </button>
          </div>
        </div>

        <!-- In-board Sandbox Cheats -->
        <div v-if="inBoard" class="sandbox-board-controls">
          <div class="sandbox-row">
            <label class="pvz-label" for="sb-sun" style="margin: 0; min-width: 70px">
              {{ msg.sandboxSun }}
            </label>
            <input
              id="sb-sun"
              v-model.number="sunInput"
              type="number"
              min="0"
              max="9990"
              class="pvz-input"
              inputmode="numeric"
            />
            <button type="button" class="pvz-btn-slate sm" @click="applySun">
              {{ msg.sandboxApply }}
            </button>
          </div>

          <div class="sandbox-row">
            <label class="pvz-label" for="sb-coins" style="margin: 0; min-width: 70px">
              {{ msg.sandboxCoins }}
            </label>
            <input
              id="sb-coins"
              v-model.number="coinsInput"
              type="number"
              min="0"
              max="999990"
              step="10"
              class="pvz-input"
              inputmode="numeric"
            />
            <button type="button" class="pvz-btn-slate sm" @click="applyCoins">
              {{ msg.sandboxApply }}
            </button>
          </div>

          <div class="sandbox-row">
            <label class="pvz-label" for="sb-speed" style="margin: 0; min-width: 70px">
              {{ msg.sandboxSpeed }}
            </label>
            <select id="sb-speed" v-model.number="speedVal" class="pvz-select" @change="applySpeed">
              <option :value="0">{{ msg.sandboxSpeedSlow }}</option>
              <option :value="1">{{ msg.sandboxSpeedNormal }}</option>
              <option :value="2">{{ msg.sandboxSpeedFast }}</option>
            </select>
          </div>

          <label class="sandbox-toggle">
            <span>{{ msg.sandboxFreePlant }}</span>
            <input v-model="freePlant" type="checkbox" @change="applyFreePlant" />
          </label>

          <label v-if="infiniteAvailable" class="sandbox-toggle">
            <span>{{ msg.sandboxInfiniteSun }}</span>
            <input v-model="infiniteSun" type="checkbox" @change="applyInfiniteSun" />
          </label>

          <label v-if="rechargeAvailable" class="sandbox-toggle">
            <span>{{ msg.sandboxInstantRecharge }}</span>
            <input v-model="instantRecharge" type="checkbox" @change="applyInstantRecharge" />
          </label>

          <div class="sandbox-action-grid">
            <button type="button" class="pvz-btn-slate sm" @click="healPlants">
              {{ msg.sandboxHeal }}
            </button>
            <button type="button" class="pvz-btn-slate sm" @click="clearZombies">
              {{ msg.sandboxClearZombies }}
            </button>
            <button
              v-if="chillAvailable"
              type="button"
              class="pvz-btn-slate sm"
              @click="chillZombies"
            >
              {{ msg.sandboxChillZombies }}
            </button>
          </div>
        </div>

        <div v-else class="sandbox-modifiers-hint">
          <h3 class="guide-subtitle">{{ msg.sandboxInBoardHintTitle }}</h3>
          <p class="guide-hint-body">{{ msg.sandboxInBoardHintBody }}</p>
          <ul class="guide-list">
            <li v-for="(item, idx) in msg.sandboxModifierPreview" :key="`mod-${idx}`">
              {{ item }}
            </li>
          </ul>
        </div>

        <div v-if="toolsFeedback" class="pvz-info-box" style="margin-top: 10px">
          {{ toolsFeedback }}
        </div>
      </PvzPanel>
    </div>

    <SettingsModal
      :open="settingsOpen"
      :is-in-game="true"
      :is-guest="true"
      :is-sandbox="true"
      :engine-ready="engineReady"
      :can-fullscreen="canFullscreen"
      :page-fullscreen="pageFullscreen"
      @close="closeSettings"
      @volume-change="onVolumeChange"
      @switch-lang-in-game="onSwitchLangInGame"
      @request-exit-home="goHome"
      @toggle-fullscreen="onToggleFullscreen"
    />

    <MobileFullscreenModal
      :open="fullscreenModalOpen"
      :can-fullscreen="canFullscreen"
      :page-fullscreen="pageFullscreen"
      @close="fullscreenModalOpen = false"
      @toggle-fullscreen="onToggleFullscreen"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import CloseIconButton from '../components/CloseIconButton.vue';
import PvzPanel from '../components/PvzPanel.vue';
import SettingsModal from '../components/SettingsModal.vue';
import MobileFullscreenModal from '../components/MobileFullscreenModal.vue';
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
import { formatAdventureStage, t, translateApiError } from '../lib/i18n';
import {
  hydrateDefaultLanguageFromServer,
  prefs,
  setLanguage,
  type LangCode,
} from '../lib/prefs';
import {
  enableButtonTaps,
  stopOverlayPropagation,
} from '../lib/touch-utils';

const params = new URLSearchParams(location.search);
const initialLevel = (() => {
  const n = Number(params.get('level') || '1');
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : 1;
})();

const shellEl = ref<HTMLElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const softKeyboardEl = ref<HTMLTextAreaElement | null>(null);
const toolbarEl = ref<HTMLElement | null>(null);
const toolbarExpandEl = ref<HTMLElement | null>(null);
const portraitBannerEl = ref<HTMLElement | null>(null);
const toolsModalEl = ref<HTMLElement | null>(null);
const panelEl = ref<HTMLElement | null>(null);

const loadPercent = ref(0);
const engineReady = ref(false);
const fatalError = ref('');

const settingsOpen = ref(false);
const fullscreenModalOpen = ref(false);
const toolsOpen = ref(false);
const portraitDismissed = ref(false);
const isPortraitMobile = ref(false);
const toolbarCollapsed = ref(false);
const canFullscreen = ref(false);
const pageFullscreen = ref(isPageFullscreen());

const inBoard = ref(false);
const selectedLevel = ref(initialLevel);
const sunInput = ref(50);
const coinsInput = ref(0);
const freePlant = ref(false);
const speedVal = ref(1);
const infiniteSun = ref(false);
const instantRecharge = ref(false);
const infiniteAvailable = ref(false);
const rechargeAvailable = ref(false);
const chillAvailable = ref(false);
const toolsFeedback = ref('');

let engineModule: PvzModule | null = null;
let pausedByTools = false;
let cleanupAudio: (() => void) | null = null;
const cleanups: Array<() => void> = [];

const msg = computed(() => t(prefs.lang));
const howToFullscreenLabel = computed(() => {
  const dict = msg.value as typeof msg.value & { howToFullscreenBtn?: string };
  return dict.howToFullscreenBtn ?? (prefs.lang === 'zh' ? '如何全屏' : 'How to Fullscreen');
});
const splashLogoUrl = computed(() => (prefs.lang === 'zh' ? uiSpriteUrls.logoZh : uiSpriteUrls.logoEn));
const showPortraitBanner = computed(() => isPortraitMobile.value && !portraitDismissed.value);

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
bindOverlayGuards(toolsModalEl);
bindOverlayGuards(portraitBannerEl);
bindOverlayGuards(panelEl);

function handleCanvasKeyDown(event: KeyboardEvent): void {
  if (
    !engineReady.value || fatalError.value ||
    settingsOpen.value || fullscreenModalOpen.value || toolsOpen.value
  ) {
    return;
  }
  handleSeedShortcut(event, engineModule);
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && toolsOpen.value) {
    e.preventDefault();
    closeSandboxTools();
  }
}

onMounted(async () => {
  updateViewportOrientation();
  window.addEventListener('resize', updateViewportOrientation);
  window.addEventListener('keydown', handleGlobalKeyDown);
  canFullscreen.value = canUsePageFullscreen(shellEl.value);
  pageFullscreen.value = isPageFullscreen();
  cleanups.push(
    subscribeFullscreenChange((active) => {
      pageFullscreen.value = active;
    })
  );

  const canvas = canvasEl.value;
  if (!canvas) return;

  canvas.addEventListener('webglcontextcreationerror', () => {
    fatalError.value =
      prefs.lang === 'zh'
        ? '浏览器无法创建 WebGL 上下文，请开启硬件加速后重试。'
        : 'WebGL context creation failed. Please enable hardware acceleration.';
  });
  canvas.addEventListener('webglcontextlost', () => {
    fatalError.value =
      prefs.lang === 'zh'
        ? '图形上下文已丢失，请刷新页面重新进入沙盒。'
        : 'WebGL context was lost. Please reload to resume.';
  });

  try {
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
            ? `沙盒引擎已中止：${String(reason)}`
            : `Engine stopped: ${String(reason)}`;
      },
    });
    engineModule = module;

    const fs = module.FS;
    fs.mkdir('/saves');
    if (!module._gardenSandboxEnable?.(initialLevel)) {
      throw new Error('Sandbox engine support unavailable');
    }

    window.onGameExit = () => {
      fatalError.value =
        prefs.lang === 'zh' ? '沙盒会话已结束。' : 'Sandbox session ended.';
    };

    loadPercent.value = 100;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 160));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    if (!settingsOpen.value && !fullscreenModalOpen.value && !toolsOpen.value) {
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
    fatalError.value = translateApiError(err, prefs.lang, {
      zh: '沙盒启动失败',
      en: 'Failed to start sandbox',
    });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateViewportOrientation);
  window.removeEventListener('keydown', handleGlobalKeyDown);
  cleanupAudio?.();
  for (const fn of cleanups) fn();
});

function focusSoftKeyboard(): void {
  if (engineModule?.wasmSoftKeyboardState?.active) {
    softKeyboardEl.value?.focus({ preventScroll: true });
  }
}

function goHome(): void {
  location.assign('/');
}

function openSettings(): void {
  settingsOpen.value = true;
}

function closeSettings(): void {
  settingsOpen.value = false;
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

function onVolumeChange(musicVolume: number, sfxVolume: number): void {
  applyAudioVolumes(engineModule, musicVolume, sfxVolume);
}

function onSwitchLangInGame(lang: LangCode): void {
  setLanguage(lang);
  location.reload();
}

function syncBoardStateFromEngine(): void {
  if (!engineModule?._gardenState) return;
  const sun = engineModule._gardenState(0);
  inBoard.value = sun >= 0;
  if (!inBoard.value) return;

  sunInput.value = sun;
  coinsInput.value = engineModule._gardenState(1);
  freePlant.value = Boolean(engineModule._gardenState(2));
  speedVal.value = engineModule._gardenState(3);

  const inf = engineModule._gardenState(7);
  infiniteAvailable.value = inf >= 0;
  infiniteSun.value = inf === 1;

  const rec = engineModule._gardenState(8);
  rechargeAvailable.value = rec >= 0;
  instantRecharge.value = rec === 1;

  chillAvailable.value = engineModule._gardenState(9) >= 0;
}

function openSandboxTools(): void {
  if (!engineModule) return;
  toolsFeedback.value = '';
  const menuLvl = engineModule._gardenSandboxMenu?.() ?? 0;
  if (menuLvl > 0) {
    selectedLevel.value = menuLvl;
  }
  syncBoardStateFromEngine();
  if (inBoard.value && engineModule._gardenState?.(4) === 0) {
    pausedByTools = true;
    engineModule._gardenChange?.(4, 1);
  } else {
    pausedByTools = false;
  }
  toolsOpen.value = true;
}

function closeSandboxTools(): void {
  toolsOpen.value = false;
  if (pausedByTools && engineModule) {
    engineModule._gardenChange?.(4, 0);
  }
  pausedByTools = false;
  canvasEl.value?.focus({ preventScroll: true });
}

function applyGardenField(field: number, value: number, feedback: string): void {
  if (!engineModule?._gardenChange?.(field, value)) {
    toolsFeedback.value =
      prefs.lang === 'zh' ? '当前画面不支持此操作。' : 'Unavailable in current state.';
    return;
  }
  toolsFeedback.value = feedback;
  syncBoardStateFromEngine();
}

function applySun(): void {
  applyGardenField(0, sunInput.value, `${msg.value.sandboxSun}: ${sunInput.value}`);
}

function applyCoins(): void {
  applyGardenField(1, coinsInput.value, `${msg.value.sandboxCoins}: ${coinsInput.value}`);
}

function applyFreePlant(): void {
  applyGardenField(
    2,
    freePlant.value ? 1 : 0,
    `${msg.value.sandboxFreePlant}: ${freePlant.value ? 'ON' : 'OFF'}`
  );
}

function applySpeed(): void {
  applyGardenField(3, speedVal.value, msg.value.sandboxSpeed);
}

function applyInfiniteSun(): void {
  applyGardenField(
    7,
    infiniteSun.value ? 1 : 0,
    `${msg.value.sandboxInfiniteSun}: ${infiniteSun.value ? 'ON' : 'OFF'}`
  );
}

function applyInstantRecharge(): void {
  applyGardenField(
    8,
    instantRecharge.value ? 1 : 0,
    `${msg.value.sandboxInstantRecharge}: ${instantRecharge.value ? 'ON' : 'OFF'}`
  );
}

function healPlants(): void {
  applyGardenField(5, 0, msg.value.sandboxHeal);
}

function clearZombies(): void {
  applyGardenField(6, 0, msg.value.sandboxClearZombies);
}

function chillZombies(): void {
  applyGardenField(9, 0, msg.value.sandboxChillZombies);
}

function jumpToLevel(): void {
  if (!engineModule) return;
  if (engineModule._gardenSandboxLevel?.(selectedLevel.value)) {
    pausedByTools = false;
    closeSandboxTools();
  } else {
    toolsFeedback.value =
      prefs.lang === 'zh'
        ? '请先回到主菜单界面再切换冒险关卡。'
        : 'Return to the Main Menu first to switch Adventure stages.';
  }
}

function reloadPage(): void {
  location.reload();
}
</script>

<style scoped>
.sandbox-pill {
  padding: 5px 10px;
  border-radius: 6px;
  background: rgba(67, 52, 33, 0.92);
  border: 1px solid #b89c5e;
  color: #ffe7a1;
  font-size: 13px;
  font-weight: 700;
}

.modal-head {
  display: flex;
  flex-wrap: nowrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.modal-head .pvz-title {
  min-width: 0;
  font-size: clamp(18px, 4.6vw, 22px);
}

.pvz-info-box {
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.4;
}

.sandbox-section,
.sandbox-board-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sandbox-section .pvz-label {
  margin-bottom: 0;
}

.sandbox-board-controls,
.sandbox-modifiers-hint {
  margin-top: 10px;
}

.sandbox-modifiers-hint {
  padding: 12px;
  border-radius: 8px;
  background: rgba(19, 17, 22, 0.55);
  border: 1px solid rgba(255, 224, 154, 0.25);
  font-size: 13.5px;
  line-height: 1.5;
}

.guide-subtitle {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 800;
  color: #ffe09a;
}

.guide-hint-body {
  margin: 0 0 6px;
  color: #f3dfad;
}

.guide-list {
  margin: 0;
  padding-left: 18px;
}

.guide-list li {
  margin-bottom: 4px;
}

.guide-list li:last-child {
  margin-bottom: 0;
}

.sandbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sandbox-row > .pvz-select,
.sandbox-row > .pvz-input {
  flex: 1 1 auto;
  min-width: 0;
}

.sandbox-row .pvz-input,
.sandbox-row .pvz-select {
  min-height: 36px;
  padding: 5px 10px;
}

.sandbox-row > button {
  flex-shrink: 0;
  white-space: nowrap;
}

.sandbox-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 4px 10px;
  border-radius: 6px;
  background: rgba(20, 18, 24, 0.55);
}

.sandbox-toggle input[type='checkbox'] {
  width: 20px;
  height: 20px;
  accent-color: #9ec95d;
}

.sandbox-action-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 8px;
}
</style>
