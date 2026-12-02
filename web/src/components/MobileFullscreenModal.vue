<template>
  <div
    v-if="open"
    ref="rootEl"
    class="pvz-modal-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="msg.fullscreenGuideTitle"
    @click.self="$emit('close')"
  >
    <PvzPanel class="pvz-modal-card mobile-fullscreen-card">
      <div class="guide-modal-header">
        <h2 class="pvz-title guide-modal-title">📱 {{ msg.fullscreenGuideTitle }}</h2>
        <CloseIconButton :label="msg.close" @click="$emit('close')" />
      </div>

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
          <h3 class="guide-subtitle">{{ msg.fullscreenGuideIosTitle }}</h3>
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
          <h3 class="guide-subtitle">{{ msg.fullscreenGuideAndroidTitle }}</h3>
          <ol class="guide-steps">
            <li v-for="(step, idx) in msg.fullscreenGuideAndroidSteps" :key="`and-${idx}`">
              {{ step }}
            </li>
          </ol>
        </div>
      </template>

      <div class="guide-modal-footer">
        <template v-if="canFullscreen">
          <button
            type="button"
            class="pvz-btn-leaf sm"
            @click="$emit('toggle-fullscreen')"
          >
            ⛶ {{ pageFullscreen ? msg.exitFullscreen : enterFullscreenNowLabel }}
          </button>
          <button type="button" class="pvz-btn-slate sm" @click="$emit('close')">
            {{ msg.close }}
          </button>
        </template>
        <button v-else type="button" class="pvz-btn-slate sm" @click="$emit('close')">
          {{ msg.dismiss }}
        </button>
      </div>
    </PvzPanel>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import CloseIconButton from './CloseIconButton.vue';
import PvzPanel from './PvzPanel.vue';
import {
  detectMobilePlatform,
  isStandaloneMode,
  type MobilePlatform,
} from '../lib/device-utils';
import { t } from '../lib/i18n';
import { prefs } from '../lib/prefs';
import { enableButtonTaps, stopOverlayPropagation } from '../lib/touch-utils';

const props = withDefaults(
  defineProps<{
    open: boolean;
    canFullscreen?: boolean;
    pageFullscreen?: boolean;
  }>(),
  {
    canFullscreen: false,
    pageFullscreen: false,
  }
);

const emit = defineEmits<{
  close: [];
  'toggle-fullscreen': [];
}>();

const rootEl = ref<HTMLElement | null>(null);
const mobilePlatform = ref<MobilePlatform>('other');
const standalone = ref(false);
let cleanupOverlay: (() => void) | null = null;
let cleanupTaps: (() => void) | null = null;

const msg = computed(() => t(prefs.lang));
const enterFullscreenNowLabel = computed(() => {
  const dict = msg.value as typeof msg.value & { enterFullscreenNow?: string };
  return (
    dict.enterFullscreenNow ??
    (prefs.lang === 'zh' ? '立即进入网页全屏' : 'Enter Fullscreen Now')
  );
});

function handleKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) {
    e.preventDefault();
    e.stopPropagation();
    emit('close');
  }
}

watch(
  () => [props.open, rootEl.value] as const,
  ([isOpen, el]) => {
    cleanupOverlay?.();
    cleanupTaps?.();
    cleanupOverlay = null;
    cleanupTaps = null;
    window.removeEventListener('keydown', handleKeyDown);
    if (!isOpen) return;
    window.addEventListener('keydown', handleKeyDown);
    mobilePlatform.value = detectMobilePlatform();
    standalone.value = isStandaloneMode();
    if (el) {
      cleanupOverlay = stopOverlayPropagation(el);
      cleanupTaps = enableButtonTaps(el);
    }
  },
  { flush: 'post' }
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyDown);
  cleanupOverlay?.();
  cleanupTaps?.();
});
</script>

<style scoped>
.guide-modal-header {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.guide-modal-title {
  font-size: clamp(17px, 4.6vw, 19px);
  min-width: 0;
}

.guide-note {
  margin: 0 0 10px;
  font-size: 13.5px;
  line-height: 1.5;
  color: #f3dfad;
}

.guide-item {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(34, 30, 38, 0.72);
  border: 1px solid rgba(255, 224, 154, 0.22);
  font-size: 13.5px;
  line-height: 1.5;
}

.guide-item + .guide-item {
  margin-top: 10px;
}

.guide-item.highlighted {
  background: rgba(88, 69, 28, 0.58);
  border-color: #f4c86a;
  color: #fff4d2;
}

.guide-item.standalone {
  margin: 0;
  background: rgba(45, 86, 46, 0.58);
  border-color: #96c76d;
  color: #ebfad6;
}

.guide-subtitle {
  margin: 0 0 6px;
  font-size: 13.5px;
  font-weight: 800;
  color: #ffe09a;
}

.guide-steps {
  margin: 0;
  padding-left: 18px;
}

.guide-steps li {
  margin-bottom: 5px;
}

.guide-steps li:last-child {
  margin-bottom: 0;
}

.guide-modal-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
</style>
