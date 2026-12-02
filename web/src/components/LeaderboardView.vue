<template>
  <div
    v-if="open"
    ref="rootEl"
    class="pvz-modal-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="msg.leaderboardTitle"
    @click.self="$emit('close')"
  >
    <PvzPanel class="pvz-modal-card wide">
      <div class="lb-header">
        <div class="lb-title-group">
          <span class="pvz-sprite-icon trophy" aria-hidden="true"></span>
          <h2 class="pvz-title">{{ msg.leaderboardTitle }}</h2>
        </div>
        <CloseIconButton :label="msg.close" @click="$emit('close')" />
      </div>

      <div v-if="user" class="lb-subtabs">
        <button
          type="button"
          class="pvz-btn-slate sm"
          :aria-pressed="activeTab === 'rankings'"
          @click="activeTab = 'rankings'"
        >
          {{ msg.tabRankings }}
        </button>
        <button
          type="button"
          class="pvz-btn-slate sm"
          :aria-pressed="activeTab === 'history'"
          @click="switchToHistory"
        >
          {{ msg.tabMyHistory }}
        </button>
        <button
          type="button"
          class="pvz-btn-leaf sm lb-submit-btn"
          @click="openSubmitModal"
        >
          {{ msg.submitScoreBtn }}
        </button>
      </div>

      <div v-if="activeTab === 'rankings'">
        <div class="lb-category-grid" role="tablist" :aria-label="msg.leaderboardTitle">
          <div
            class="lb-category-card cat-survival"
            :class="{ active: !isPuzzleMode }"
            role="group"
            :aria-label="msg.lbGroupSurvival"
          >
            <div class="cat-header">
              <span class="cat-title">🌻 {{ msg.lbGroupSurvival }}</span>
              <span class="cat-sub">{{ msg.lbGroupSurvivalSub }}</span>
            </div>
            <div class="cat-tabs">
              <button
                v-for="mode in SURVIVAL_ENDLESS_MODES"
                :key="mode.key"
                type="button"
                role="tab"
                class="mode-tab-btn"
                :class="{ active: selectedMode === mode.key }"
                :aria-selected="selectedMode === mode.key"
                @click="selectMode(mode.key)"
              >
                {{ formatModeShortLabel(prefs.lang, mode.key) }}
              </button>
            </div>
          </div>

          <div
            class="lb-category-card cat-puzzle"
            :class="{ active: isPuzzleMode }"
            role="group"
            :aria-label="msg.lbGroupPuzzle"
          >
            <div class="cat-header">
              <span class="cat-title">🏺 {{ msg.lbGroupPuzzle }}</span>
              <span class="cat-sub">{{ msg.lbGroupPuzzleSub }}</span>
            </div>
            <div class="cat-tabs">
              <button
                v-for="mode in PUZZLE_ENDLESS_MODES"
                :key="mode.key"
                type="button"
                role="tab"
                class="mode-tab-btn"
                :class="{ active: selectedMode === mode.key }"
                :aria-selected="selectedMode === mode.key"
                @click="selectMode(mode.key)"
              >
                {{ formatModeShortLabel(prefs.lang, mode.key) }}
              </button>
            </div>
          </div>
        </div>

        <div class="lb-meta-bar" :class="isPuzzleMode ? 'is-puzzle' : 'is-survival'">
          <span>{{ formatModeLabel(prefs.lang, selectedMode) }}</span>
          <span>{{ formatUnitLabel(prefs.lang, currentModeUnit) }}</span>
        </div>

        <div v-if="errorMsg" class="pvz-error-box">{{ errorMsg }}</div>
        <div v-else-if="loading" class="lb-empty">{{ msg.loadingText }}</div>
        <div v-else-if="!entries.length" class="lb-empty">{{ msg.noLeaderboardEntries }}</div>
        <div v-else class="lb-table-wrap">
          <table class="lb-table">
            <thead>
              <tr>
                <th>{{ msg.rankCol }}</th>
                <th>{{ msg.playerCol }}</th>
                <th>{{ msg.saveOriginCol }}</th>
                <th>{{ msg.scoreCol }}</th>
                <th>{{ msg.timeCol }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(entry, idx) in entries" :key="`${entry.userId}-${idx}`">
                <td class="rank-cell" :class="rankClass(entry.rank ?? idx + 1)">
                  <span v-if="(entry.rank ?? idx + 1) <= 3" class="rank-medal" aria-hidden="true">{{
                    rankMedal(entry.rank ?? idx + 1)
                  }}</span>
                  #{{ entry.rank ?? idx + 1 }}
                </td>
                <td>
                  <div class="player-name">{{ entry.displayName || entry.username }}</div>
                  <div v-if="entry.saveName || entry.saveNameSnapshot" class="save-subname">
                    {{ entry.saveName || entry.saveNameSnapshot }}
                  </div>
                </td>
                <td>
                  <span
                    class="pvz-badge"
                    :class="
                      (entry.originType || entry.originTypeSnapshot) === 'full_unlock'
                        ? 'origin-full'
                        : 'origin-zero'
                    "
                  >
                    {{ formatOriginLabel(prefs.lang, entry.originType || entry.originTypeSnapshot) }}
                  </span>
                </td>
                <td class="score-cell">
                  {{ entry.score }} {{ formatUnitLabel(prefs.lang, currentModeUnit, true) }}
                </td>
                <td class="time-cell">{{ formatLocalDateTime(entry.submittedAt, prefs.lang) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else-if="activeTab === 'history'">
        <div v-if="historyError" class="pvz-error-box">{{ historyError }}</div>
        <div v-else-if="historyLoading" class="lb-empty">{{ msg.loadingText }}</div>
        <div v-else-if="!myHistory.length" class="lb-empty">{{ msg.noLeaderboardEntries }}</div>
        <div v-else class="lb-table-wrap">
          <table class="lb-table">
            <thead>
              <tr>
                <th>{{ msg.selectMode }}</th>
                <th>{{ msg.saveOriginCol }}</th>
                <th>{{ msg.scoreCol }}</th>
                <th>{{ msg.timeCol }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in myHistory" :key="row.id ?? idx">
                <td>{{ formatModeLabel(prefs.lang, row.modeKey) }}</td>
                <td>
                  <span
                    class="pvz-badge"
                    :class="
                      (row.originType || row.originTypeSnapshot) === 'full_unlock'
                        ? 'origin-full'
                        : 'origin-zero'
                    "
                  >
                    {{ formatOriginLabel(prefs.lang, row.originType || row.originTypeSnapshot) }}
                  </span>
                  <span v-if="row.saveName || row.saveNameSnapshot" class="save-subname" style="margin-left: 6px">
                    {{ row.saveName || row.saveNameSnapshot }}
                  </span>
                </td>
                <td class="score-cell">
                  {{ row.score }}
                  {{ formatUnitLabel(prefs.lang, getModeUnit(row.modeKey), true) }}
                </td>
                <td class="time-cell">{{ formatLocalDateTime(row.submittedAt, prefs.lang) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </PvzPanel>

    <!-- Submit Score Modal -->
    <div
      v-if="submitOpen"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.submitModalTitle"
      style="z-index: 110"
      @click.self="submitOpen = false"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="lb-header">
          <h3 class="pvz-title">{{ msg.submitModalTitle }}</h3>
          <CloseIconButton :label="msg.close" @click="submitOpen = false" />
        </div>

        <div v-if="submitLoading" class="lb-empty">{{ msg.loadingText }}</div>
        <div v-else-if="!submittable.length" class="lb-empty">{{ msg.noSubmittableSaves }}</div>
        <div v-else class="submit-form">
          <div>
            <label class="pvz-label" for="lb-submit-save">{{ msg.selectSave }}</label>
            <select id="lb-submit-save" v-model="chosenSaveId" class="pvz-select">
              <option v-for="s in availableSaveChoices" :key="s.saveId" :value="s.saveId">
                {{ s.saveName }} ({{ formatOriginLabel(prefs.lang, s.originType) }})
              </option>
            </select>
          </div>

          <div>
            <label class="pvz-label" for="lb-submit-mode">{{ msg.selectMode }}</label>
            <select id="lb-submit-mode" v-model="chosenModeKey" class="pvz-select">
              <option v-for="m in modesForChosenSave" :key="m.modeKey" :value="m.modeKey">
                {{ formatModeLabel(prefs.lang, m.modeKey) }} · {{ m.score }}
                {{ formatUnitLabel(prefs.lang, m.unit, true) }}
              </option>
            </select>
          </div>

          <div v-if="selectedSubmittable" class="pvz-info-box">
            {{ confirmSummaryText }}
          </div>

          <div v-if="submitFeedback" class="pvz-info-box">{{ submitFeedback }}</div>
          <div v-if="submitError" class="pvz-error-box">{{ submitError }}</div>

          <div class="submit-actions">
            <button type="button" class="pvz-btn-slate sm" @click="submitOpen = false">
              {{ msg.cancel }}
            </button>
            <button
              type="button"
              class="pvz-btn-leaf sm"
              :disabled="!selectedSubmittable || submittingScore"
              @click="confirmSubmitScore"
            >
              {{ submittingScore ? msg.submitting : msg.confirm }}
            </button>
          </div>
        </div>
      </PvzPanel>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import CloseIconButton from './CloseIconButton.vue';
import PvzPanel from './PvzPanel.vue';
import {
  api,
  type LeaderboardEntry,
  type ModeKey,
  type ScoreUnit,
  type SubmittableRecord,
  type User,
} from '../lib/api';
import {
  ENDLESS_MODES,
  PUZZLE_ENDLESS_MODES,
  SURVIVAL_ENDLESS_MODES,
  formatLocalDateTime,
  formatModeLabel,
  formatModeShortLabel,
  formatOriginLabel,
  formatUnitLabel,
  t,
  translateApiError,
} from '../lib/i18n';
import { prefs } from '../lib/prefs';
import { enableButtonTaps, stopOverlayPropagation } from '../lib/touch-utils';

const props = withDefaults(
  defineProps<{
    open: boolean;
    user: User | null;
    isInGame?: boolean;
  }>(),
  {
    isInGame: false,
  }
);

const emit = defineEmits<{
  close: [];
}>();

type RawErrorState = { err: unknown; fallback: { zh: string; en: string } } | null;

const rootEl = ref<HTMLElement | null>(null);
const activeTab = ref<'rankings' | 'history'>('rankings');
const selectedMode = ref<ModeKey>('survival_pool');
const entries = ref<LeaderboardEntry[]>([]);
const currentModeUnit = ref<ScoreUnit>('flags');
const loading = ref(false);
const errorRaw = ref<RawErrorState>(null);
const errorMsg = computed(() =>
  errorRaw.value
    ? translateApiError(errorRaw.value.err, prefs.lang, errorRaw.value.fallback)
    : ''
);

const myHistory = ref<LeaderboardEntry[]>([]);
const submittable = ref<SubmittableRecord[]>([]);
const historyLoading = ref(false);
const historyErrorRaw = ref<RawErrorState>(null);
const historyError = computed(() =>
  historyErrorRaw.value
    ? translateApiError(historyErrorRaw.value.err, prefs.lang, historyErrorRaw.value.fallback)
    : ''
);

const submitOpen = ref(false);
const submitLoading = ref(false);
const chosenSaveId = ref('');
const chosenModeKey = ref<ModeKey>('survival_pool');
const submittingScore = ref(false);
const submitFeedback = ref('');
const submitErrorRaw = ref<RawErrorState>(null);
const submitError = computed(() =>
  submitErrorRaw.value
    ? translateApiError(submitErrorRaw.value.err, prefs.lang, submitErrorRaw.value.fallback)
    : ''
);

const msg = computed(() => t(prefs.lang));
const isPuzzleMode = computed(() => PUZZLE_ENDLESS_MODES.some((m) => m.key === selectedMode.value));

function rankMedal(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return '';
}

function rankClass(rank: number): string {
  if (rank === 1) return 'rank-1';
  if (rank === 2) return 'rank-2';
  if (rank === 3) return 'rank-3';
  return '';
}

let cleanupOverlay: (() => void) | null = null;
let cleanupTaps: (() => void) | null = null;
let fetchSeq = 0;

function getModeUnit(modeKey: ModeKey): ScoreUnit {
  return ENDLESS_MODES.find((m) => m.key === modeKey)?.unit ?? 'flags';
}

async function fetchRankings(modeKey: ModeKey): Promise<void> {
  const seq = ++fetchSeq;
  loading.value = true;
  errorRaw.value = null;
  try {
    const res = await api.getLeaderboard(modeKey);
    if (seq !== fetchSeq) return;
    entries.value = res.entries;
    currentModeUnit.value = res.unit || getModeUnit(modeKey);
  } catch (err) {
    if (seq !== fetchSeq) return;
    errorRaw.value = {
      err,
      fallback: { zh: '加载排行榜失败', en: 'Failed to load leaderboard' },
    };
  } finally {
    if (seq === fetchSeq) {
      loading.value = false;
    }
  }
}

async function fetchMyLeaderboardData(): Promise<void> {
  if (!props.user) return;
  historyLoading.value = true;
  historyErrorRaw.value = null;
  try {
    const res = await api.getMyLeaderboard();
    myHistory.value = res.history;
    submittable.value = res.submittable.filter((r) => r.score > 0);
  } catch (err) {
    historyErrorRaw.value = {
      err,
      fallback: { zh: '加载提交记录失败', en: 'Failed to load submissions' },
    };
  } finally {
    historyLoading.value = false;
  }
}

function selectMode(modeKey: ModeKey): void {
  selectedMode.value = modeKey;
  void fetchRankings(modeKey);
}

function switchToHistory(): void {
  activeTab.value = 'history';
  void fetchMyLeaderboardData();
}

async function openSubmitModal(): Promise<void> {
  submitFeedback.value = '';
  submitErrorRaw.value = null;
  submitOpen.value = true;
  submitLoading.value = true;
  try {
    await fetchMyLeaderboardData();
    if (submittable.value.length > 0) {
      chosenSaveId.value = submittable.value[0].saveId;
      chosenModeKey.value = submittable.value[0].modeKey;
    }
  } finally {
    submitLoading.value = false;
  }
}

const availableSaveChoices = computed(() => {
  const seen = new Map<string, SubmittableRecord>();
  for (const row of submittable.value) {
    if (!seen.has(row.saveId)) seen.set(row.saveId, row);
  }
  return Array.from(seen.values());
});

const modesForChosenSave = computed(() =>
  submittable.value.filter((row) => row.saveId === chosenSaveId.value)
);

watch(chosenSaveId, (saveId) => {
  const rows = submittable.value.filter((r) => r.saveId === saveId);
  if (rows.length > 0 && !rows.some((r) => r.modeKey === chosenModeKey.value)) {
    chosenModeKey.value = rows[0].modeKey;
  }
});

const selectedSubmittable = computed(() =>
  submittable.value.find(
    (r) => r.saveId === chosenSaveId.value && r.modeKey === chosenModeKey.value
  )
);

const confirmSummaryText = computed(() => {
  const item = selectedSubmittable.value;
  if (!item) return '';
  return msg.value.confirmSubmitSummary
    .replace('{mode}', formatModeLabel(prefs.lang, item.modeKey))
    .replace('{score}', String(item.score))
    .replace('{unit}', formatUnitLabel(prefs.lang, item.unit, true));
});

async function confirmSubmitScore(): Promise<void> {
  const item = selectedSubmittable.value;
  if (!item) return;
  submittingScore.value = true;
  submitErrorRaw.value = null;
  submitFeedback.value = '';
  try {
    const res = await api.submitLeaderboard({
      saveId: item.saveId,
      modeKey: item.modeKey,
    });
    submitFeedback.value = res.duplicate
      ? msg.value.submitDuplicate
      : msg.value.submitSuccessRank.replace('{rank}', String(res.rank ?? '?'));
    selectedMode.value = item.modeKey;
    await Promise.all([fetchRankings(item.modeKey), fetchMyLeaderboardData()]);
  } catch (err) {
    submitErrorRaw.value = {
      err,
      fallback: { zh: '提交失败', en: 'Submission failed' },
    };
  } finally {
    submittingScore.value = false;
  }
}

function handleKeyDown(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || !props.open) return;
  e.preventDefault();
  e.stopPropagation();
  if (submitOpen.value) {
    if (!submittingScore.value) {
      submitOpen.value = false;
    }
    return;
  }
  emit('close');
}

watch(
  () => [props.open, rootEl.value] as const,
  ([isOpen, el]) => {
    cleanupOverlay?.();
    cleanupTaps?.();
    cleanupOverlay = null;
    cleanupTaps = null;
    window.removeEventListener('keydown', handleKeyDown);
    if (!isOpen) {
      submitOpen.value = false;
      fetchSeq += 1;
      return;
    }
    window.addEventListener('keydown', handleKeyDown);
    activeTab.value = 'rankings';
    void fetchRankings(selectedMode.value);
    if (el && props.isInGame) {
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
.lb-header {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.lb-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.lb-header .pvz-title {
  font-size: clamp(18px, 4.8vw, 24px);
  line-height: 1.2;
}

.lb-subtabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.lb-submit-btn {
  margin-left: auto;
}

.lb-category-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
  margin-bottom: 12px;
}

@media (min-width: 720px) {
  .lb-category-grid {
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  }
}

.lb-category-card {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 224, 154, 0.22);
  background: rgba(18, 16, 21, 0.56);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.lb-category-card.cat-survival {
  border-color: rgba(132, 194, 82, 0.32);
  background: rgba(24, 38, 20, 0.52);
}

.lb-category-card.cat-survival.active {
  border-color: rgba(162, 224, 102, 0.62);
  background: rgba(30, 48, 24, 0.66);
}

.lb-category-card.cat-puzzle {
  border-color: rgba(226, 178, 86, 0.34);
  background: rgba(44, 32, 18, 0.52);
}

.lb-category-card.cat-puzzle.active {
  border-color: rgba(244, 204, 106, 0.68);
  background: rgba(56, 40, 20, 0.66);
}

.cat-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.cat-title {
  font-family: var(--pvz-display);
  font-size: 13.5px;
  font-weight: 800;
  color: #fff2cc;
}

.cat-survival .cat-title {
  color: #d6f49d;
}

.cat-puzzle .cat-title {
  color: #ffe09a;
}

.cat-sub {
  font-size: 11.5px;
  color: #cfc4a6;
}

.cat-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
}

.mode-tab-btn {
  padding: 6px 11px;
  border-radius: 6px;
  border: 1px solid #7d705c;
  background: rgba(24, 21, 26, 0.78);
  color: #e2d8bd;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  min-height: 36px;
  touch-action: manipulation;
}

.cat-survival .mode-tab-btn.active {
  background: #4d782b;
  border-color: #b4dc7c;
  color: #fff8d6;
}

.cat-puzzle .mode-tab-btn.active {
  background: #8a5b1a;
  border-color: #f4cc6a;
  color: #fff8df;
}

.lb-meta-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 12px;
  margin-bottom: 10px;
  border-radius: 8px;
  border: 1px solid rgba(255, 224, 154, 0.24);
  background: rgba(18, 16, 20, 0.55);
  font-size: 13px;
  color: #f3dfad;
  font-weight: 700;
}

.lb-meta-bar.is-survival {
  border-color: rgba(156, 212, 96, 0.45);
  background: rgba(34, 56, 24, 0.56);
  color: #e4f8c4;
}

.lb-meta-bar.is-puzzle {
  border-color: rgba(244, 198, 96, 0.48);
  background: rgba(66, 46, 20, 0.56);
  color: #ffe5a8;
}

.lb-table-wrap {
  overflow-x: auto;
}

.lb-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.lb-table th,
.lb-table td {
  padding: 9px 10px;
  text-align: left;
  border-bottom: 1px solid rgba(255, 224, 154, 0.16);
}

.lb-table th {
  color: #f5d88f;
  font-size: 13px;
}

.rank-cell {
  font-weight: 900;
  color: #ffe09a;
  white-space: nowrap;
}

.rank-cell.rank-1 {
  color: #ffe57f;
}

.rank-cell.rank-2 {
  color: #e8eef5;
}

.rank-cell.rank-3 {
  color: #f4b782;
}

.rank-medal {
  margin-right: 4px;
}

.score-cell {
  font-weight: 900;
  color: #d6f49d;
  white-space: nowrap;
}

.time-cell {
  font-size: 12.5px;
  color: #cfc5ab;
  white-space: nowrap;
}

.player-name {
  font-weight: 700;
}

.save-subname {
  font-size: 12px;
  color: #c8bea3;
}

.lb-empty {
  text-align: center;
  padding: 26px 12px;
  color: #ddd2b4;
}

.submit-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.submit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
