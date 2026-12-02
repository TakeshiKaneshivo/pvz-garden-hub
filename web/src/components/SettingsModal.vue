<template>
  <div
    v-if="open"
    ref="rootEl"
    class="pvz-modal-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="msg.settingsTitle"
    @click.self="$emit('close')"
  >
    <PvzPanel class="pvz-modal-card">
      <div class="settings-header">
        <h2 class="pvz-title settings-title">{{ msg.settings }}</h2>
        <div class="settings-header-actions">
          <button
            v-if="isInGame && canFullscreen"
            type="button"
            class="pvz-btn-slate sm header-fs-btn"
            @click="$emit('toggle-fullscreen')"
          >
            ⛶ {{ pageFullscreen ? msg.exitFullscreen : msg.enterFullscreen }}
          </button>
          <button
            v-else-if="isInGame && mobilePlatform !== 'other' && !standalone"
            type="button"
            class="pvz-btn-slate sm header-fs-btn"
            @click="openFullscreenGuide"
          >
            📱 {{ msg.fullscreenGuideBtn }}
          </button>
          <CloseIconButton :label="msg.close" @click="$emit('close')" />
        </div>
      </div>

      <section v-if="isInGame" class="settings-card quick-actions-card">
        <h3 class="settings-card-title">{{ msg.quickActionsTitle }}</h3>

        <template v-if="!isGuest && !isSandbox">
          <div class="quick-actions-grid">
            <button
              type="button"
              class="pvz-btn-leaf sm"
              :disabled="!engineReady || savingNow"
              @click="$emit('request-save')"
            >
              {{ savingNow ? msg.savingProgress : msg.saveProgress }}
            </button>
            <button
              type="button"
              class="pvz-btn-slate sm"
              :disabled="!engineReady || savingNow"
              @click="$emit('request-save-exit')"
            >
              {{ msg.saveAndExit }}
            </button>
          </div>

          <div v-if="syncStatus === 'pending' && engineReady" class="quick-sync-strip">
            <span class="pvz-badge sync-pending">{{ msg.syncPending }}</span>
            <button
              type="button"
              class="pvz-btn-slate sm"
              :disabled="savingNow"
              @click="$emit('request-retry-sync')"
            >
              {{ msg.retrySync }}
            </button>
          </div>
        </template>

        <button
          v-else
          type="button"
          class="pvz-btn-slate sm subtle-danger quick-full-btn"
          @click="$emit('request-exit-home')"
        >
          {{ msg.backHome }}
        </button>
      </section>

      <section class="settings-card prefs-card">
        <h3 class="settings-card-title">{{ msg.preferencesTitle }}</h3>

        <div class="pref-lang-row">
          <span class="pvz-label pref-lang-label">{{ msg.languageLabel }}</span>
          <div class="lang-toggle-row">
            <button
              type="button"
              class="pvz-btn-slate sm"
              :aria-pressed="currentLang === 'zh'"
              :disabled="isInGame && (!engineReady || savingNow)"
              @click="onSelectLang('zh')"
            >
              {{ msg.langZh }}
            </button>
            <button
              type="button"
              class="pvz-btn-slate sm"
              :aria-pressed="currentLang === 'en'"
              :disabled="isInGame && (!engineReady || savingNow)"
              @click="onSelectLang('en')"
            >
              {{ msg.langEn }}
            </button>
          </div>
        </div>

        <div v-if="pendingLang && isInGame" class="lang-restart-box">
          <p>{{ msg.inGameLangNote }}</p>
          <div class="lang-restart-actions">
            <button
              type="button"
              class="pvz-btn-leaf sm"
              :disabled="!engineReady || savingNow"
              @click="confirmInGameLangSwitch"
            >
              {{ isGuest ? msg.restartGuestLang : msg.saveAndSwitchLang }}
            </button>
            <button type="button" class="pvz-btn-slate sm" @click="pendingLang = null">
              {{ msg.cancel }}
            </button>
          </div>
        </div>

        <div class="pref-volume-grid">
          <div class="pref-volume-item">
            <label class="pvz-label" for="pvz-music-slider">
              {{ msg.musicVolume }}: {{ prefs.musicVolume }}%
            </label>
            <input
              id="pvz-music-slider"
              type="range"
              min="0"
              max="100"
              step="1"
              :value="prefs.musicVolume"
              class="pvz-slider"
              @input="onMusicInput"
            />
          </div>

          <div class="pref-volume-item">
            <label class="pvz-label" for="pvz-sfx-slider">
              {{ msg.sfxVolume }}: {{ prefs.sfxVolume }}%
            </label>
            <input
              id="pvz-sfx-slider"
              type="range"
              min="0"
              max="100"
              step="1"
              :value="prefs.sfxVolume"
              class="pvz-slider"
              @input="onSfxInput"
            />
          </div>
        </div>
      </section>

      <div class="accordion-stack">
        <div v-if="mobilePlatform === 'other'" class="accordion-item">
          <button
            type="button"
            class="accordion-trigger"
            :aria-expanded="shortcutsOpen"
            aria-controls="settings-shortcuts"
            @click="shortcutsOpen = !shortcutsOpen"
          >
            <span>{{ msg.shortcutsTitle }}</span>
            <svg
              class="accordion-chevron"
              :class="{ open: shortcutsOpen }"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 7.5L10 12.5L15 7.5"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>

          <div v-show="shortcutsOpen" id="settings-shortcuts" class="help-box">
            <table class="shortcut-table">
              <thead>
                <tr>
                  <th scope="col">{{ msg.shortcutKey }}</th>
                  <th scope="col">{{ msg.shortcutAction }}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><kbd>1</kbd>–<kbd>9</kbd></td><td>{{ msg.shortcutFirstNine }}</td></tr>
                <tr><td><kbd>0</kbd></td><td>{{ msg.shortcutTenth }}</td></tr>
                <tr><td><kbd>{{ msg.shortcutSpace }}</kbd></td><td>{{ msg.shortcutPause }}</td></tr>
                <tr><td><kbd>Esc</kbd></td><td>{{ msg.shortcutCancel }}</td></tr>
              </tbody>
            </table>
            <p class="guide-note">{{ msg.shortcutNote }}</p>
          </div>
        </div>

        <div class="accordion-item">
          <button
            type="button"
            class="accordion-trigger"
            :aria-expanded="controlsOpen"
            @click="controlsOpen = !controlsOpen"
          >
            <span>{{ msg.controlsHelpTitle }}</span>
            <svg
              class="accordion-chevron"
              :class="{ open: controlsOpen }"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 7.5L10 12.5L15 7.5"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>

          <div v-if="controlsOpen" class="help-box">
            <div class="guide-group">
              <h4 class="guide-subtitle">{{ msg.controlsDesktopTitle }}</h4>
              <ul class="guide-list">
                <li v-for="(point, idx) in msg.controlsDesktopPoints" :key="`desk-${idx}`">
                  {{ point }}
                </li>
              </ul>
            </div>
            <div class="guide-group">
              <h4 class="guide-subtitle">{{ msg.controlsMobileTitle }}</h4>
              <ul class="guide-list">
                <li v-for="(point, idx) in msg.controlsMobilePoints" :key="`mob-${idx}`">
                  {{ point }}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div class="accordion-item">
          <button
            type="button"
            class="accordion-trigger"
            :aria-expanded="fullscreenGuideOpen"
            @click="fullscreenGuideOpen = !fullscreenGuideOpen"
          >
            <span>{{ msg.fullscreenGuideTitle }}</span>
            <svg
              class="accordion-chevron"
              :class="{ open: fullscreenGuideOpen }"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 7.5L10 12.5L15 7.5"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>

          <div
            v-if="fullscreenGuideOpen"
            ref="fullscreenGuideEl"
            class="help-box fullscreen-guide-box"
          >
            <p class="guide-note">{{ msg.fullscreenGuideNote }}</p>
            <p v-if="standalone" class="guide-item standalone">
              {{ msg.fullscreenGuideStandalone }}
            </p>
            <template v-else>
              <div
                v-if="mobilePlatform === 'ios' || mobilePlatform === 'other'"
                class="guide-item"
                :class="{ highlighted: mobilePlatform === 'ios' }"
              >
                <h4 class="guide-subtitle">{{ msg.fullscreenGuideIosTitle }}</h4>
                <ol class="guide-steps">
                  <li v-for="(step, idx) in msg.fullscreenGuideIosSteps" :key="`ios-${idx}`">
                    {{ step }}
                  </li>
                </ol>
              </div>
              <div
                v-if="mobilePlatform === 'android' || mobilePlatform === 'other'"
                class="guide-item"
                :class="{ highlighted: mobilePlatform === 'android' }"
              >
                <h4 class="guide-subtitle">{{ msg.fullscreenGuideAndroidTitle }}</h4>
                <ol class="guide-steps">
                  <li v-for="(step, idx) in msg.fullscreenGuideAndroidSteps" :key="`and-${idx}`">
                    {{ step }}
                  </li>
                </ol>
              </div>
            </template>
          </div>
        </div>
      </div>
    </PvzPanel>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import CloseIconButton from './CloseIconButton.vue';
import PvzPanel from './PvzPanel.vue';
import {
  detectMobilePlatform,
  isStandaloneMode,
  type MobilePlatform,
} from '../lib/device-utils';
import { prefs, setLanguage, setVolumes, type LangCode } from '../lib/prefs';
import { t } from '../lib/i18n';
import { enableButtonTaps, stopOverlayPropagation } from '../lib/touch-utils';

const props = withDefaults(
  defineProps<{
    open: boolean;
    isInGame?: boolean;
    isGuest?: boolean;
    isSandbox?: boolean;
    focusFullscreenGuide?: boolean;
    engineReady?: boolean;
    savingNow?: boolean;
    syncStatus?: 'synced' | 'syncing' | 'pending';
    canFullscreen?: boolean;
    pageFullscreen?: boolean;
  }>(),
  {
    isInGame: false,
    isGuest: false,
    isSandbox: false,
    focusFullscreenGuide: false,
    engineReady: false,
    savingNow: false,
    syncStatus: 'synced',
    canFullscreen: false,
    pageFullscreen: false,
  }
);

const emit = defineEmits<{
  close: [];
  'volume-change': [musicVolume: number, sfxVolume: number];
  'switch-lang-in-game': [lang: LangCode];
  'request-save': [];
  'request-save-exit': [];
  'request-retry-sync': [];
  'request-exit-home': [];
  'toggle-fullscreen': [];
}>();

const rootEl = ref<HTMLElement | null>(null);
const fullscreenGuideEl = ref<HTMLElement | null>(null);
const pendingLang = ref<LangCode | null>(null);
const shortcutsOpen = ref(false);
const controlsOpen = ref(false);
const fullscreenGuideOpen = ref(false);
const mobilePlatform = ref<MobilePlatform>('other');
const standalone = ref(false);
let cleanupOverlay: (() => void) | null = null;
let cleanupTaps: (() => void) | null = null;

const currentLang = computed(() => prefs.lang);
const msg = computed(() => t(prefs.lang));

function openFullscreenGuide(): void {
  fullscreenGuideOpen.value = true;
  void nextTick(() => {
    fullscreenGuideEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function handleKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) {
    e.preventDefault();
    e.stopPropagation();
    emit('close');
  }
}

watch(
  () => [props.open, rootEl.value, props.focusFullscreenGuide] as const,
  ([isOpen, el, shouldFocusGuide]) => {
    cleanupOverlay?.();
    cleanupTaps?.();
    cleanupOverlay = null;
    cleanupTaps = null;
    window.removeEventListener('keydown', handleKeyDown);
    if (!isOpen) {
      pendingLang.value = null;
      shortcutsOpen.value = false;
      controlsOpen.value = false;
      fullscreenGuideOpen.value = false;
      return;
    }
    window.addEventListener('keydown', handleKeyDown);
    mobilePlatform.value = detectMobilePlatform();
    standalone.value = isStandaloneMode();
    if (el && props.isInGame) {
      cleanupOverlay = stopOverlayPropagation(el);
      cleanupTaps = enableButtonTaps(el);
    }
    if (shouldFocusGuide) {
      openFullscreenGuide();
    }
  },
  { flush: 'post' }
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyDown);
  cleanupOverlay?.();
  cleanupTaps?.();
});

function onSelectLang(lang: LangCode): void {
  if (props.isInGame && (!props.engineReady || props.savingNow)) return;
  if (lang === prefs.lang) {
    pendingLang.value = null;
    return;
  }
  if (!props.isInGame) {
    setLanguage(lang);
    return;
  }
  pendingLang.value = lang;
}

function confirmInGameLangSwitch(): void {
  if (!pendingLang.value || (props.isInGame && (!props.engineReady || props.savingNow))) return;
  const target = pendingLang.value;
  pendingLang.value = null;
  emit('switch-lang-in-game', target);
}

function onMusicInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  setVolumes(value, prefs.sfxVolume);
  emit('volume-change', prefs.musicVolume, prefs.sfxVolume);
}

function onSfxInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  setVolumes(prefs.musicVolume, value);
  emit('volume-change', prefs.musicVolume, prefs.sfxVolume);
}
</script>

<style scoped>
.settings-header {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.settings-title {
  font-size: clamp(18px, 4.8vw, 20px);
  min-width: 0;
}

.settings-header-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: nowrap;
  flex-shrink: 0;
}

.header-fs-btn {
  white-space: nowrap;
}

@media (max-width: 380px) {
  .settings-header-actions {
    gap: 6px;
  }
}

.settings-card {
  padding: 14px;
  border-radius: 10px;
  background: rgba(19, 17, 22, 0.5);
  border: 1px solid rgba(255, 224, 154, 0.2);
}

.settings-card + .settings-card,
.settings-card + .accordion-stack {
  margin-top: 12px;
}

.settings-card-title {
  margin: 0 0 10px;
  font-family: var(--pvz-display);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--pvz-gold);
}

.quick-actions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@media (max-width: 440px) {
  .quick-actions-grid {
    grid-template-columns: 1fr;
  }
}

.quick-sync-strip {
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(168, 94, 24, 0.24);
  border: 1px solid rgba(244, 184, 96, 0.45);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.quick-full-btn {
  width: 100%;
}

.pref-lang-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.pref-lang-label {
  margin-bottom: 0;
}

.lang-toggle-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.lang-restart-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(112, 82, 28, 0.48);
  border: 1px solid #d4af64;
  font-size: 13.5px;
}

.lang-restart-box p {
  margin: 0 0 8px;
}

.lang-restart-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pref-volume-grid {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 224, 154, 0.14);
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

@media (min-width: 500px) {
  .pref-volume-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
}

.pref-volume-item {
  min-width: 0;
}

.pref-volume-item .pvz-label {
  margin-bottom: 2px;
  font-size: 13.5px;
}

.pvz-slider {
  width: 100%;
  accent-color: #9ec95d;
  height: 26px;
  cursor: pointer;
}

.accordion-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.accordion-item {
  border-radius: 10px;
  background: rgba(19, 17, 22, 0.55);
  border: 1px solid rgba(255, 224, 154, 0.22);
  overflow: hidden;
}

.accordion-trigger {
  width: 100%;
  min-height: 44px;
  padding: 10px 14px;
  background: transparent;
  border: 0;
  color: var(--pvz-gold);
  font-family: var(--pvz-display);
  font-size: 15px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
}

@media (hover: hover) and (pointer: fine) {
  .accordion-trigger:hover {
    background: rgba(255, 224, 154, 0.08);
  }
}

.accordion-trigger:focus-visible {
  outline: 2px solid #f7db88;
  outline-offset: -2px;
}

.accordion-chevron {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  transition: transform 160ms ease;
}

.accordion-chevron.open {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .accordion-chevron {
    transition: none;
  }
}

.help-box {
  padding: 10px 14px 12px;
  border-top: 1px solid rgba(255, 224, 154, 0.14);
  font-size: 13.5px;
  line-height: 1.5;
}

.help-box p {
  margin: 4px 0;
}

.shortcut-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 8px;
}

.shortcut-table th,
.shortcut-table td {
  text-align: left;
  vertical-align: top;
  padding: 5px 0;
}

.shortcut-table th {
  color: var(--pvz-gold);
}

.shortcut-table td {
  border-top: 1px solid rgba(255, 224, 154, 0.14);
}

.shortcut-table :is(th, td):first-child {
  width: 1%;
  white-space: nowrap;
  padding-right: 14px;
}

.shortcut-table kbd {
  display: inline-block;
  padding: 0 5px;
  border: 1px solid rgba(255, 224, 154, 0.22);
  border-radius: 4px;
  background: rgba(255, 224, 154, 0.08);
  font: inherit;
}

.guide-group + .guide-group {
  margin-top: 10px;
}

.guide-subtitle {
  margin: 0 0 5px;
  font-size: 13.5px;
  font-weight: 800;
  color: #ffe09a;
}

.guide-list,
.guide-steps {
  margin: 0;
  padding-left: 18px;
}

.guide-list li,
.guide-steps li {
  margin-bottom: 5px;
  line-height: 1.5;
}

.guide-list li:last-child,
.guide-steps li:last-child {
  margin-bottom: 0;
}

.fullscreen-guide-box {
  margin-bottom: 0;
}

.guide-note {
  color: #f3dfad;
}

.guide-item {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(34, 30, 38, 0.72);
  border: 1px solid rgba(255, 224, 154, 0.22);
}

.guide-item.highlighted {
  background: rgba(88, 69, 28, 0.58);
  border-color: #f4c86a;
  color: #fff4d2;
}

.guide-item.standalone {
  background: rgba(45, 86, 46, 0.58);
  border-color: #96c76d;
  color: #ebfad6;
}
</style>
