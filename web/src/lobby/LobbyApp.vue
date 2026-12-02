<template>
  <div class="lobby-shell">
    <!-- Top bar always stays at the top on both desktop & mobile portrait -->
    <header class="lobby-topbar">
      <nav class="topbar-actions" aria-label="Primary">
        <button type="button" class="pvz-btn-gold sm topbar-lb-btn" @click="leaderboardOpen = true">
          <span class="pvz-sprite-icon trophy" aria-hidden="true"></span>
          <span>{{ msg.leaderboard }}</span>
        </button>
        <span class="toolbar-divider" aria-hidden="true"></span>
        <div class="topbar-utility-group">
          <div class="settings-btn-wrap">
            <button
              type="button"
              class="pvz-btn-slate sm topbar-settings-btn"
              :aria-label="msg.settings"
              :title="msg.settings"
              @click="openSettings"
            >
              <svg
                class="topbar-gear-icon"
                width="17"
                height="17"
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
              <span class="topbar-settings-label">{{ msg.settings }}</span>
            </button>
            <div
              v-if="!booting && !user && authView === 'home' && showLangHint"
              class="lang-hint-popover"
              role="status"
              aria-live="polite"
            >
              <span class="lang-hint-arrow" aria-hidden="true"></span>
              <div class="lang-hint-body">
                <p class="lang-hint-zh">{{ msg.langHintZh }}</p>
                <p class="lang-hint-en">{{ msg.langHintEn }}</p>
              </div>
              <button
                type="button"
                class="lang-hint-close"
                aria-label="Close language hint"
                @click="dismissLangHint"
              >
                ×
              </button>
            </div>
          </div>
          <button
            v-if="user"
            type="button"
            class="pvz-btn-slate sm subtle-danger topbar-logout-btn"
            @click="handleLogoutClick"
          >
            {{ msg.logout }}
          </button>
        </div>
      </nav>
    </header>

    <main class="lobby-main">
      <div v-if="booting" class="lobby-loading">
        <div class="pvz-glass-card"><p>{{ msg.loadingText }}</p></div>
      </div>

      <!-- LOGGED-OUT ENTRY -->
      <template v-else-if="!user">
        <section v-if="authView === 'home'" class="entry-section">
          <div class="hero-header">
            <h1 class="pvz-title hero-title">
              <img
                v-if="heroLogoUrl"
                :src="heroLogoUrl"
                :alt="msg.siteTitle"
                class="hero-logo-img"
              />
              <span :class="heroLogoUrl ? 'sr-only' : ''">{{ msg.siteTitle }}</span>
            </h1>
            <p class="hero-subtitle">{{ msg.siteSubtitle }}</p>
          </div>

          <div class="pvz-glass-card auth-card home-login-card">
            <h2 class="pvz-title home-login-title">{{ msg.login }}</h2>
            <form class="pvz-form" @submit.prevent="submitLogin">
              <div>
                <label class="pvz-label" for="login-user">{{ msg.username }}</label>
                <input
                  id="login-user"
                  v-model.trim="loginForm.username"
                  type="text"
                  class="pvz-input"
                  autocomplete="username"
                  required
                />
              </div>
              <div>
                <label class="pvz-label" for="login-pass">{{ msg.password }}</label>
                <input
                  id="login-pass"
                  v-model="loginForm.password"
                  type="password"
                  class="pvz-input"
                  autocomplete="current-password"
                  required
                />
              </div>
              <div v-if="authError" class="pvz-error-box">{{ authError }}</div>
              <button type="submit" class="pvz-btn-leaf primary" :disabled="authBusy">
                {{ authBusy ? msg.submitting : msg.login }}
              </button>
            </form>
            <div class="auth-switch">
              <button type="button" class="text-link-btn" @click="openAuthView('register')">
                {{ msg.noAccountRegister }}
              </button>
            </div>
          </div>

          <footer class="sandbox-footer home-alt-links">
            <button
              type="button"
              class="sandbox-discreet-link discreet-link-btn"
              @click="openAuthView('guest')"
            >
              {{ msg.guestDiscreetLink }}
            </button>
            <a href="/sandbox.html" class="sandbox-discreet-link">
              {{ msg.sandboxDiscreetLink }}
            </a>
          </footer>
        </section>

        <!-- REGISTER VIEW -->
        <section v-else-if="authView === 'register'" class="auth-form-wrap">
          <div class="pvz-glass-card auth-card">
            <div class="modal-head">
              <h2 class="pvz-title">{{ msg.register }}</h2>
              <button type="button" class="pvz-btn-slate sm" @click="openAuthView('home')">
                {{ msg.backHome }}
              </button>
            </div>
            <form class="pvz-form" @submit.prevent="submitRegister">
              <div>
                <label class="pvz-label" for="reg-user">{{ msg.username }}</label>
                <input
                  id="reg-user"
                  v-model.trim="registerForm.username"
                  type="text"
                  class="pvz-input"
                  autocomplete="username"
                  required
                />
                <small class="field-hint">{{ msg.usernameHint }}</small>
              </div>
              <div>
                <label class="pvz-label" for="reg-display">{{ msg.displayName }}</label>
                <input
                  id="reg-display"
                  v-model.trim="registerForm.displayName"
                  type="text"
                  class="pvz-input"
                  autocomplete="nickname"
                  required
                />
              </div>
              <div>
                <label class="pvz-label" for="reg-pass">{{ msg.password }}</label>
                <input
                  id="reg-pass"
                  v-model="registerForm.password"
                  type="password"
                  class="pvz-input"
                  autocomplete="new-password"
                  required
                />
                <small class="field-hint">{{ msg.passwordHint }}</small>
              </div>
              <div>
                <label class="pvz-label" for="reg-pass2">{{ msg.confirmPassword }}</label>
                <input
                  id="reg-pass2"
                  v-model="registerForm.confirmPassword"
                  type="password"
                  class="pvz-input"
                  autocomplete="new-password"
                  required
                />
              </div>
              <div v-if="authError" class="pvz-error-box">{{ authError }}</div>
              <button type="submit" class="pvz-btn-leaf primary" :disabled="authBusy">
                {{ authBusy ? msg.submitting : msg.register }}
              </button>
            </form>
            <div class="auth-switch">
              <button type="button" class="text-link-btn" @click="openAuthView('login')">
                {{ msg.hasAccountLogin }}
              </button>
            </div>
          </div>
        </section>

        <!-- GUEST PICKER VIEW -->
        <section v-else-if="authView === 'guest'" class="guest-picker-wrap">
          <div class="guest-header">
            <h2 class="pvz-title" style="font-size: 26px">{{ msg.guestPickerTitle }}</h2>
            <button type="button" class="pvz-btn-slate sm" @click="openAuthView('home')">
              {{ msg.backHome }}
            </button>
          </div>
          <div class="pvz-info-box" style="margin-bottom: 16px">{{ msg.guestBanner }}</div>
          <div class="guest-grid">
            <article class="pvz-glass-card entry-card">
              <h3 class="pvz-title">{{ msg.guestFromZeroTitle }}</h3>
              <p class="card-desc">{{ msg.guestFromZeroDesc }}</p>
              <a href="/play.html?guest=1&preset=from_zero" class="pvz-btn-leaf primary card-cta">
                {{ msg.guestStartPlay }}
              </a>
            </article>
            <article class="pvz-glass-card entry-card">
              <h3 class="pvz-title">{{ msg.guestFullUnlockTitle }}</h3>
              <p class="card-desc">{{ msg.guestFullUnlockDesc }}</p>
              <a href="/play.html?guest=1&preset=full_unlock" class="pvz-btn-gold primary card-cta">
                {{ msg.guestStartPlay }}
              </a>
            </article>
          </div>
        </section>
      </template>

      <!-- LOGGED-IN SAVE LOBBY -->
      <template v-else>
        <section class="saves-lobby">
          <div class="pvz-glass-card saves-header">
            <div class="saves-welcome">
              <span class="saves-welcome-eyebrow">
                {{ msg.lobbyWelcome }} · <span class="user-sub">@{{ user.username }}</span>
              </span>
              <h1 class="pvz-title saves-welcome-title" :title="user.displayName">
                {{ user.displayName }}
              </h1>
            </div>
            <div class="saves-header-btns">
              <button type="button" class="pvz-btn-leaf primary create-save-btn" @click="openCreateSaveModal">
                {{ msg.createSave }}
              </button>
            </div>
          </div>

          <div v-if="lobbyError" class="pvz-error-box" style="margin-bottom: 14px">{{ lobbyError }}</div>

          <div v-if="savesLoading" class="lobby-loading">
            <div class="pvz-glass-card"><p>{{ msg.loadingText }}</p></div>
          </div>
          <div v-else-if="!sortedSaves.length" class="pvz-glass-card empty-saves-panel">
            <p>{{ msg.emptySaves }}</p>
          </div>
          <div v-else class="saves-grid">
            <article
              v-for="save in sortedSaves"
              :key="save.id"
              class="pvz-glass-card save-card"
              :class="save.originType === 'full_unlock' ? 'origin-full' : 'origin-zero'"
            >
              <div class="save-card-top">
                <h2 class="pvz-title save-name">{{ save.name }}</h2>
                <div class="save-badges">
                  <span
                    class="pvz-badge"
                    :class="save.originType === 'full_unlock' ? 'origin-full' : 'origin-zero'"
                  >
                    {{ formatOriginLabel(prefs.lang, save.originType) }}
                  </span>
                  <span class="pvz-badge" :class="syncBadgeClass(save.id)">
                    {{ syncBadgeText(save.id) }}
                  </span>
                </div>
              </div>

              <div class="save-meta-list">
                <div class="save-meta-row">
                  <span class="meta-label">{{ msg.lastSavedAt }}</span>
                  <span class="meta-val">{{ formatLocalDateTime(save.savedAt, prefs.lang) }}</span>
                </div>
                <div class="save-meta-row">
                  <span class="meta-label">{{ msg.recentProgress }}</span>
                  <span class="meta-val">
                    {{ formatSaveSummary(prefs.lang, save.summaryMode, save.summaryProgress) }}
                  </span>
                </div>
              </div>

              <div class="save-card-actions">
                <button
                  type="button"
                  class="pvz-btn-leaf primary load-btn"
                  @click="handleLoadSave(save)"
                >
                  {{ msg.loadGame }}
                </button>
                <div class="more-menu-wrap">
                  <button
                    type="button"
                    class="pvz-btn-slate sm"
                    @click.stop="toggleMoreMenu(save.id)"
                  >
                    {{ msg.moreActions }} ▾
                  </button>
                  <div v-if="openMenuSaveId === save.id" class="more-dropdown" @click.stop>
                    <button type="button" class="dropdown-item" @click="openRenameModal(save)">
                      {{ msg.rename }}
                    </button>
                    <button type="button" class="dropdown-item" @click="openBackupsModal(save)">
                      {{ msg.backups }}
                    </button>
                    <button type="button" class="dropdown-item danger" @click="openDeleteModal(save)">
                      {{ msg.deleteSave }}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <footer class="sandbox-footer">
            <a href="/sandbox.html" class="sandbox-discreet-link">
              {{ msg.sandboxDiscreetLink }}
            </a>
          </footer>
        </section>
      </template>
    </main>

    <!-- CREATE SAVE MODAL -->
    <div
      v-if="createOpen"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.createSaveModalTitle"
      @click.self="createOpen = false"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.createSaveModalTitle }}</h2>
          <CloseIconButton :label="msg.close" @click="createOpen = false" />
        </div>
        <form class="pvz-form" @submit.prevent="submitCreateSave">
          <div>
            <label class="pvz-label" for="new-save-name">{{ msg.saveNameLabel }}</label>
            <input
              id="new-save-name"
              v-model.trim="createForm.name"
              type="text"
              class="pvz-input"
              maxlength="40"
              :placeholder="msg.saveNamePlaceholder"
              required
            />
          </div>

          <div>
            <span class="pvz-label">{{ msg.originTypeLabel }}</span>
            <div class="origin-picker-grid">
              <button
                type="button"
                class="origin-option-card"
                :class="{ selected: createForm.originType === 'from_zero' }"
                @click="createForm.originType = 'from_zero'"
              >
                <strong>{{ msg.originFromZero }}</strong>
                <small>{{ msg.fromZeroRuleDesc }}</small>
              </button>
              <button
                type="button"
                class="origin-option-card"
                :class="{ selected: createForm.originType === 'full_unlock' }"
                @click="createForm.originType = 'full_unlock'"
              >
                <strong>{{ msg.originFullUnlock }}</strong>
                <small>{{ msg.fullUnlockRuleDesc }}</small>
              </button>
            </div>
          </div>

          <div v-if="modalError" class="pvz-error-box">{{ modalError }}</div>
          <div class="modal-footer-btns">
            <button type="button" class="pvz-btn-slate sm" @click="createOpen = false">
              {{ msg.cancel }}
            </button>
            <button type="submit" class="pvz-btn-leaf sm" :disabled="modalBusy">
              {{ modalBusy ? msg.submitting : msg.create }}
            </button>
          </div>
        </form>
      </PvzPanel>
    </div>

    <!-- RENAME MODAL -->
    <div
      v-if="renameTarget"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.renameSaveTitle"
      @click.self="renameTarget = null"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.renameSaveTitle }}</h2>
          <CloseIconButton :label="msg.close" @click="renameTarget = null" />
        </div>
        <form class="pvz-form" @submit.prevent="submitRename">
          <div>
            <label class="pvz-label" for="rename-input">{{ msg.saveNameLabel }}</label>
            <input
              id="rename-input"
              v-model.trim="renameValue"
              type="text"
              class="pvz-input"
              maxlength="40"
              required
            />
          </div>
          <div v-if="modalError" class="pvz-error-box">{{ modalError }}</div>
          <div class="modal-footer-btns">
            <button type="button" class="pvz-btn-slate sm" @click="renameTarget = null">
              {{ msg.cancel }}
            </button>
            <button type="submit" class="pvz-btn-leaf sm" :disabled="modalBusy">
              {{ modalBusy ? msg.submitting : msg.confirm }}
            </button>
          </div>
        </form>
      </PvzPanel>
    </div>

    <!-- DELETE CONFIRM MODAL -->
    <div
      v-if="deleteTarget"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.deleteConfirmTitle"
      @click.self="deleteTarget = null"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.deleteConfirmTitle }}</h2>
          <CloseIconButton :label="msg.close" @click="deleteTarget = null" />
        </div>
        <p><strong>{{ deleteTarget.name }}</strong></p>
        <p>{{ msg.deleteConfirmBody }}</p>
        <div v-if="modalError" class="pvz-error-box" style="margin-bottom: 12px">{{ modalError }}</div>
        <div class="modal-footer-btns">
          <button type="button" class="pvz-btn-slate sm" @click="deleteTarget = null">
            {{ msg.cancel }}
          </button>
          <button
            type="button"
            class="pvz-btn-danger sm"
            :disabled="modalBusy"
            @click="confirmDeleteSave"
          >
            {{ modalBusy ? msg.submitting : msg.deleteSave }}
          </button>
        </div>
      </PvzPanel>
    </div>

    <!-- BACKUP HISTORY & RESTORE MODAL -->
    <div
      v-if="backupsTarget"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.backupsTitle"
      @click.self="backupsTarget = null"
    >
      <PvzPanel class="pvz-modal-card wide">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.backupsTitle }} — {{ backupsTarget.name }}</h2>
          <CloseIconButton :label="msg.close" @click="backupsTarget = null" />
        </div>

        <div v-if="backupFeedback" class="pvz-info-box" style="margin-bottom: 12px">{{ backupFeedback }}</div>
        <div v-if="modalError" class="pvz-error-box" style="margin-bottom: 12px">{{ modalError }}</div>

        <div v-if="backupsLoading" style="padding: 20px; text-align: center">{{ msg.loadingText }}</div>
        <div v-else-if="!backupsList.length" style="padding: 20px; text-align: center">
          {{ msg.backupsEmpty }}
        </div>
        <div v-else class="backups-list">
          <div v-for="b in backupsList" :key="b.id" class="backup-row">
            <div>
              <strong>{{ msg.revisionLabel }} r{{ b.revision }}</strong>
              <div class="save-subname">
                {{ formatLocalDateTime(b.savedAt, prefs.lang) }} · {{ formatBytes(b.sizeBytes) }}
              </div>
            </div>
            <button
              type="button"
              class="pvz-btn-leaf sm"
              :disabled="modalBusy"
              @click="restoreBackupItem(b)"
            >
              {{ msg.restoreVersion }}
            </button>
          </div>
        </div>
      </PvzPanel>
    </div>

    <!-- PENDING LOCAL UPLOAD PROMPT ON LOAD -->
    <div
      v-if="pendingLoadPrompt"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.pendingLoadTitle"
      @click.self="pendingLoadPrompt = null"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.pendingLoadTitle }}</h2>
          <CloseIconButton :label="msg.close" @click="pendingLoadPrompt = null" />
        </div>
        <p>
          {{
            msg.pendingLoadBody.replace(
              '{time}',
              formatLocalDateTime(pendingLoadPrompt.pending.updatedAt, prefs.lang)
            )
          }}
        </p>
        <div v-if="modalError" class="pvz-error-box" style="margin-bottom: 12px">{{ modalError }}</div>
        <div class="stack-actions">
          <button
            type="button"
            class="pvz-btn-leaf primary"
            :disabled="modalBusy"
            @click="retryPendingUploadAndLoad"
          >
            {{ msg.retryUploadThenLoad }}
          </button>
          <button
            type="button"
            class="pvz-btn-slate"
            :disabled="modalBusy"
            @click="resumePendingDirectly"
          >
            {{ msg.resumeLocalPending }}
          </button>
          <button
            type="button"
            class="pvz-btn-danger"
            :disabled="modalBusy"
            @click="discardPendingAndLoadCloud"
          >
            {{ msg.discardLocalLoadCloud }}
          </button>
        </div>
      </PvzPanel>
    </div>

    <!-- PENDING LOCAL UPLOAD WARNING BEFORE LOGOUT -->
    <div
      v-if="pendingLogoutOpen"
      class="pvz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="msg.pendingLogoutTitle"
      @click.self="pendingLogoutOpen = false"
    >
      <PvzPanel class="pvz-modal-card">
        <div class="modal-head">
          <h2 class="pvz-title">{{ msg.pendingLogoutTitle }}</h2>
          <CloseIconButton :label="msg.close" @click="pendingLogoutOpen = false" />
        </div>
        <p>{{ msg.pendingLogoutBody }}</p>
        <div v-if="modalError" class="pvz-error-box" style="margin-bottom: 12px">{{ modalError }}</div>
        <div class="stack-actions">
          <button
            type="button"
            class="pvz-btn-leaf primary"
            :disabled="modalBusy"
            @click="retryAllPendingThenLogout"
          >
            {{ msg.retrySyncBeforeLogout }}
          </button>
          <button
            type="button"
            class="pvz-btn-slate"
            :disabled="modalBusy"
            @click="logoutKeepLocal"
          >
            {{ msg.keepLocalAndLogout }}
          </button>
          <button
            type="button"
            class="pvz-btn-danger"
            :disabled="modalBusy"
            @click="logoutDiscardLocal"
          >
            {{ msg.discardLocalAndLogout }}
          </button>
        </div>
      </PvzPanel>
    </div>

    <!-- SETTINGS & LEADERBOARD MODALS -->
    <SettingsModal :open="settingsOpen" @close="settingsOpen = false" />
    <LeaderboardView :open="leaderboardOpen" :user="user" @close="leaderboardOpen = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import CloseIconButton from '../components/CloseIconButton.vue';
import PvzPanel from '../components/PvzPanel.vue';
import SettingsModal from '../components/SettingsModal.vue';
import LeaderboardView from '../components/LeaderboardView.vue';
import {
  ApiError,
  api,
  type OriginType,
  type SaveBackup,
  type SaveRecord,
  type User,
} from '../lib/api';
import { uiSpriteUrls } from '../lib/assets-loader';
import {
  formatLocalDateTime,
  formatOriginLabel,
  formatSaveSummary,
  t,
  translateApiError,
} from '../lib/i18n';
import {
  acknowledgePendingSave,
  clearAllPendingForUser,
  deletePendingSave,
  listPendingSavesForUser,
  type PendingSaveEntry,
} from '../lib/offline-db';
import { LANG_HINT_SEEN_KEY, prefs } from '../lib/prefs';

type AuthView = 'home' | 'login' | 'register' | 'guest';

type RawErrorState = { err: unknown; fallback: { zh: string; en: string } } | null;

const booting = ref(true);
const user = ref<User | null>(null);
const authView = ref<AuthView>('home');
const authBusy = ref(false);
const authErrorRaw = ref<RawErrorState>(null);
const authError = computed(() =>
  authErrorRaw.value
    ? translateApiError(authErrorRaw.value.err, prefs.lang, authErrorRaw.value.fallback)
    : ''
);

const loginForm = reactive({ username: '', password: '' });
const registerForm = reactive({
  username: '',
  displayName: '',
  password: '',
  confirmPassword: '',
});

const saves = ref<SaveRecord[]>([]);
const savesLoading = ref(false);
const lobbyErrorRaw = ref<RawErrorState>(null);
const lobbyError = computed(() =>
  lobbyErrorRaw.value
    ? translateApiError(lobbyErrorRaw.value.err, prefs.lang, lobbyErrorRaw.value.fallback)
    : ''
);
const pendingBySaveId = ref<Record<string, PendingSaveEntry>>({});
const syncingSaveIds = ref<Record<string, boolean>>({});

const settingsOpen = ref(false);
const leaderboardOpen = ref(false);

function readShowLangHint(): boolean {
  try {
    return !localStorage.getItem(LANG_HINT_SEEN_KEY);
  } catch {
    return false;
  }
}

const showLangHint = ref(readShowLangHint());

function dismissLangHint(): void {
  showLangHint.value = false;
  try {
    localStorage.setItem(LANG_HINT_SEEN_KEY, '1');
  } catch {
    // Ignore storage write errors in restricted browsing contexts
  }
}

function openSettings(): void {
  dismissLangHint();
  settingsOpen.value = true;
}

watch(settingsOpen, (isOpen) => {
  if (isOpen) dismissLangHint();
});

const openMenuSaveId = ref<string | null>(null);
const createOpen = ref(false);
const createForm = reactive<{ name: string; originType: OriginType }>({
  name: '',
  originType: 'from_zero',
});

const renameTarget = ref<SaveRecord | null>(null);
const renameValue = ref('');
const deleteTarget = ref<SaveRecord | null>(null);
const backupsTarget = ref<SaveRecord | null>(null);
const backupsList = ref<SaveBackup[]>([]);
const backupsLoading = ref(false);
const backupFeedback = ref('');

const pendingLoadPrompt = ref<{ save: SaveRecord; pending: PendingSaveEntry } | null>(null);
const pendingLogoutOpen = ref(false);

const modalBusy = ref(false);
const modalErrorRaw = ref<RawErrorState>(null);
const modalError = computed(() =>
  modalErrorRaw.value
    ? translateApiError(modalErrorRaw.value.err, prefs.lang, modalErrorRaw.value.fallback)
    : ''
);

const msg = computed(() => t(prefs.lang));
const heroLogoUrl = computed(() => (prefs.lang === 'zh' ? uiSpriteUrls.logoZh : uiSpriteUrls.logoEn));

const sortedSaves = computed(() =>
  [...saves.value].sort((a, b) => {
    const dt = new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime();
    if (dt !== 0) return dt;
    return b.id.localeCompare(a.id);
  })
);

function closeDropdownOnDocClick(): void {
  openMenuSaveId.value = null;
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  if (settingsOpen.value || leaderboardOpen.value) return;
  if (!modalBusy.value) {
    if (pendingLogoutOpen.value) {
      e.preventDefault();
      pendingLogoutOpen.value = false;
      return;
    }
    if (pendingLoadPrompt.value) {
      e.preventDefault();
      pendingLoadPrompt.value = null;
      return;
    }
    if (backupsTarget.value) {
      e.preventDefault();
      backupsTarget.value = null;
      return;
    }
    if (deleteTarget.value) {
      e.preventDefault();
      deleteTarget.value = null;
      return;
    }
    if (renameTarget.value) {
      e.preventDefault();
      renameTarget.value = null;
      return;
    }
    if (createOpen.value) {
      e.preventDefault();
      createOpen.value = false;
      return;
    }
  }
  if (openMenuSaveId.value) {
    e.preventDefault();
    openMenuSaveId.value = null;
  }
}

onMounted(async () => {
  document.addEventListener('click', closeDropdownOnDocClick);
  window.addEventListener('keydown', handleGlobalKeyDown);
  const params = new URLSearchParams(location.search);
  const viewParam = params.get('view');
  if (viewParam === 'leaderboard') {
    leaderboardOpen.value = true;
  }

  try {
    const res = await api.me();
    user.value = res.user;
    if (res.user) {
      await loadLobbyData(res.user.id);
    }
  } catch (err) {
    lobbyErrorRaw.value = {
      err,
      fallback: { zh: '会话校验失败', en: 'Failed to verify session' },
    };
  } finally {
    booting.value = false;
  }
});

onBeforeUnmount(() => {
  document.removeEventListener('click', closeDropdownOnDocClick);
  window.removeEventListener('keydown', handleGlobalKeyDown);
});

async function loadLobbyData(userId: string): Promise<void> {
  savesLoading.value = true;
  lobbyErrorRaw.value = null;
  try {
    const [savesRes, pendingList] = await Promise.all([
      api.listSaves(),
      listPendingSavesForUser(userId).catch(() => [] as PendingSaveEntry[]),
    ]);
    saves.value = savesRes.saves;
    const map: Record<string, PendingSaveEntry> = {};
    for (const p of pendingList) {
      map[p.saveId] = p;
    }
    pendingBySaveId.value = map;
  } catch (err) {
    lobbyErrorRaw.value = {
      err,
      fallback: { zh: '加载存档失败', en: 'Failed to load saves' },
    };
  } finally {
    savesLoading.value = false;
  }
}

function openAuthView(next: AuthView): void {
  authErrorRaw.value = null;
  authView.value = next === 'login' ? 'home' : next;
}

async function submitLogin(): Promise<void> {
  authBusy.value = true;
  authErrorRaw.value = null;
  try {
    const res = await api.login({
      username: loginForm.username,
      password: loginForm.password,
    });
    user.value = res.user;
    loginForm.password = '';
    await loadLobbyData(res.user.id);
  } catch (err) {
    authErrorRaw.value = {
      err,
      fallback: { zh: '登录失败', en: 'Login failed' },
    };
  } finally {
    authBusy.value = false;
  }
}

async function submitRegister(): Promise<void> {
  authBusy.value = true;
  authErrorRaw.value = null;
  try {
    const res = await api.register({
      username: registerForm.username,
      displayName: registerForm.displayName,
      password: registerForm.password,
      confirmPassword: registerForm.confirmPassword,
    });
    user.value = res.user;
    registerForm.password = '';
    registerForm.confirmPassword = '';
    await loadLobbyData(res.user.id);
  } catch (err) {
    authErrorRaw.value = {
      err,
      fallback: { zh: '注册失败', en: 'Registration failed' },
    };
  } finally {
    authBusy.value = false;
  }
}

function syncBadgeClass(saveId: string): string {
  if (syncingSaveIds.value[saveId]) return 'sync-ing';
  if (pendingBySaveId.value[saveId]) return 'sync-pending';
  return 'sync-ok';
}

function syncBadgeText(saveId: string): string {
  if (syncingSaveIds.value[saveId]) return msg.value.syncSyncing;
  if (pendingBySaveId.value[saveId]) return msg.value.syncPending;
  return msg.value.syncSynced;
}

function toggleMoreMenu(saveId: string): void {
  openMenuSaveId.value = openMenuSaveId.value === saveId ? null : saveId;
}

function openCreateSaveModal(): void {
  modalErrorRaw.value = null;
  createForm.name = '';
  createForm.originType = 'from_zero';
  createOpen.value = true;
}

async function submitCreateSave(): Promise<void> {
  if (!user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    const res = await api.createSave({
      name: createForm.name,
      originType: createForm.originType,
    });
    saves.value = [res.save, ...saves.value];
    createOpen.value = false;
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '创建存档失败', en: 'Failed to create save' },
    };
  } finally {
    modalBusy.value = false;
  }
}

function openRenameModal(save: SaveRecord): void {
  openMenuSaveId.value = null;
  modalErrorRaw.value = null;
  renameTarget.value = save;
  renameValue.value = save.name;
}

async function submitRename(): Promise<void> {
  if (!renameTarget.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    const res = await api.renameSave(renameTarget.value.id, renameValue.value);
    saves.value = saves.value.map((s) => (s.id === res.save.id ? res.save : s));
    renameTarget.value = null;
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '重命名失败', en: 'Rename failed' },
    };
  } finally {
    modalBusy.value = false;
  }
}

function openDeleteModal(save: SaveRecord): void {
  openMenuSaveId.value = null;
  modalErrorRaw.value = null;
  deleteTarget.value = save;
}

async function confirmDeleteSave(): Promise<void> {
  if (!deleteTarget.value || !user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    const id = deleteTarget.value.id;
    await api.deleteSave(id);
    await deletePendingSave(user.value.id, id).catch(() => {});
    const nextPending = { ...pendingBySaveId.value };
    delete nextPending[id];
    pendingBySaveId.value = nextPending;
    saves.value = saves.value.filter((s) => s.id !== id);
    deleteTarget.value = null;
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '删除失败', en: 'Delete failed' },
    };
  } finally {
    modalBusy.value = false;
  }
}

async function openBackupsModal(save: SaveRecord): Promise<void> {
  openMenuSaveId.value = null;
  modalErrorRaw.value = null;
  backupFeedback.value = '';
  backupsTarget.value = save;
  backupsLoading.value = true;
  try {
    const res = await api.listBackups(save.id);
    backupsList.value = res.backups;
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '加载备份失败', en: 'Failed to load backups' },
    };
  } finally {
    backupsLoading.value = false;
  }
}

async function restoreBackupItem(backup: SaveBackup): Promise<void> {
  if (!backupsTarget.value || !user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  backupFeedback.value = '';
  try {
    const res = await api.restoreBackup(backupsTarget.value.id, backup.id);
    saves.value = saves.value.map((s) => (s.id === res.save.id ? res.save : s));
    await deletePendingSave(user.value.id, res.save.id).catch(() => {});
    const nextPending = { ...pendingBySaveId.value };
    delete nextPending[res.save.id];
    pendingBySaveId.value = nextPending;
    backupFeedback.value = msg.value.restoreSuccess;
    const listRes = await api.listBackups(res.save.id);
    backupsList.value = listRes.backups;
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '恢复失败', en: 'Restore failed' },
    };
  } finally {
    modalBusy.value = false;
  }
}

function handleLoadSave(save: SaveRecord): void {
  const pending = pendingBySaveId.value[save.id];
  if (pending) {
    modalErrorRaw.value = null;
    pendingLoadPrompt.value = { save, pending };
    return;
  }
  location.assign(`/play.html?saveId=${encodeURIComponent(save.id)}`);
}

async function retryPendingUploadAndLoad(): Promise<void> {
  if (!pendingLoadPrompt.value || !user.value) return;
  const { save, pending } = pendingLoadPrompt.value;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  syncingSaveIds.value = { ...syncingSaveIds.value, [save.id]: true };
  try {
    const { save: synced } = await api.putSaveBundle(save.id, {
      expectedRevision: pending.expectedRevision,
      lastActiveMode: pending.lastActiveMode,
      files: pending.files,
    });
    const remaining = await acknowledgePendingSave(pending, synced.revision, synced.contentSha256);
    const nextPending = { ...pendingBySaveId.value };
    if (remaining) {
      pendingBySaveId.value = { ...nextPending, [save.id]: remaining };
      pendingLoadPrompt.value = { save: synced, pending: remaining };
      return;
    }
    delete nextPending[save.id];
    pendingBySaveId.value = nextPending;
    location.assign(`/play.html?saveId=${encodeURIComponent(save.id)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      // Let the player handle 3-way conflict resolution cleanly on boot or resume pending
      location.assign(`/play.html?saveId=${encodeURIComponent(save.id)}&usePending=1`);
      return;
    }
    modalErrorRaw.value = {
      err,
      fallback: { zh: '重试上传失败', en: 'Upload retry failed' },
    };
  } finally {
    syncingSaveIds.value = { ...syncingSaveIds.value, [save.id]: false };
    modalBusy.value = false;
  }
}

function resumePendingDirectly(): void {
  if (!pendingLoadPrompt.value) return;
  const saveId = pendingLoadPrompt.value.save.id;
  location.assign(`/play.html?saveId=${encodeURIComponent(saveId)}&usePending=1`);
}

async function discardPendingAndLoadCloud(): Promise<void> {
  if (!pendingLoadPrompt.value || !user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  const saveId = pendingLoadPrompt.value.save.id;
  try {
    await deletePendingSave(user.value.id, saveId);
    const nextPending = { ...pendingBySaveId.value };
    delete nextPending[saveId];
    pendingBySaveId.value = nextPending;
    location.assign(`/play.html?saveId=${encodeURIComponent(saveId)}`);
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '丢弃本地修改失败', en: 'Failed to discard local edits' },
    };
  } finally {
    modalBusy.value = false;
  }
}

async function handleLogoutClick(): Promise<void> {
  if (!user.value) return;
  try {
    const pending = await listPendingSavesForUser(user.value.id).catch(() => []);
    if (pending.length > 0) {
      modalErrorRaw.value = null;
      pendingLogoutOpen.value = true;
      return;
    }
    await performLogout();
  } catch (err) {
    lobbyErrorRaw.value = {
      err,
      fallback: { zh: '退出登录失败', en: 'Logout failed' },
    };
  }
}

async function retryAllPendingThenLogout(): Promise<void> {
  if (!user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    const pendingList = await listPendingSavesForUser(user.value.id);
    for (const p of pendingList) {
      const { save: synced } = await api.putSaveBundle(p.saveId, {
        expectedRevision: p.expectedRevision,
        lastActiveMode: p.lastActiveMode,
        files: p.files,
      });
      const remaining = await acknowledgePendingSave(p, synced.revision, synced.contentSha256);
      const nextPending = { ...pendingBySaveId.value };
      if (remaining) {
        pendingBySaveId.value = { ...nextPending, [p.saveId]: remaining };
        modalErrorRaw.value = {
          err: '',
          fallback: {
            zh: '检测到新的本地进度，请再次同步后退出。',
            en: 'New local progress was detected. Sync again before logging out.',
          },
        };
        return;
      }
      delete nextPending[p.saveId];
      pendingBySaveId.value = nextPending;
    }
    pendingLogoutOpen.value = false;
    await performLogout();
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      modalErrorRaw.value = {
        err: '',
        fallback: {
          zh: '检测到云端存档版本冲突，请先打开对应存档解决冲突，或选择保留/丢弃本地修改后再退出。',
          en: 'Cloud save version conflict detected. Please open the conflicting save to resolve it, or choose to keep/discard local edits before logging out.',
        },
      };
    } else {
      modalErrorRaw.value = {
        err,
        fallback: { zh: '退出前同步失败', en: 'Sync failed before logout' },
      };
    }
  } finally {
    modalBusy.value = false;
  }
}

async function logoutKeepLocal(): Promise<void> {
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    pendingLogoutOpen.value = false;
    await performLogout();
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '退出登录失败', en: 'Logout failed' },
    };
  } finally {
    modalBusy.value = false;
  }
}

async function logoutDiscardLocal(): Promise<void> {
  if (!user.value) return;
  modalBusy.value = true;
  modalErrorRaw.value = null;
  try {
    await clearAllPendingForUser(user.value.id);
    pendingBySaveId.value = {};
    pendingLogoutOpen.value = false;
    await performLogout();
  } catch (err) {
    modalErrorRaw.value = {
      err,
      fallback: { zh: '清除本地离线修改失败', en: 'Failed to discard local edits' },
    };
  } finally {
    modalBusy.value = false;
  }
}

async function performLogout(): Promise<void> {
  try {
    await api.logout();
  } catch (err) {
    console.warn('Logout request failed:', err);
    lobbyErrorRaw.value = {
      err,
      fallback: { zh: '退出登录请求失败', en: 'Logout request failed' },
    };
  } finally {
    user.value = null;
    saves.value = [];
    pendingBySaveId.value = {};
    authView.value = 'home';
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
</script>

<style scoped>
.lobby-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
}

.lobby-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: max(10px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) 10px
    max(18px, env(safe-area-inset-left));
  background: transparent;
  border-bottom: 0;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

.topbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.topbar-utility-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.topbar-lb-btn,
.topbar-settings-btn,
.topbar-logout-btn {
  white-space: nowrap;
  flex-shrink: 0;
}

.topbar-gear-icon {
  display: block;
  flex-shrink: 0;
  pointer-events: none;
}

.settings-btn-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.lang-hint-popover {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 30;
  width: max-content;
  max-width: min(260px, calc(100vw - 24px));
  padding: 9px 10px 9px 12px;
  border-radius: 10px;
  background: rgba(24, 34, 22, 0.96);
  border: 1px solid rgba(255, 224, 154, 0.55);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: #fff6dc;
}

.lang-hint-arrow {
  position: absolute;
  top: -7px;
  right: 26px;
  width: 12px;
  height: 12px;
  background: rgba(24, 34, 22, 0.96);
  border-top: 1px solid rgba(255, 224, 154, 0.55);
  border-left: 1px solid rgba(255, 224, 154, 0.55);
  transform: rotate(45deg);
  animation: lang-hint-bounce 1.8s ease-in-out infinite;
}

@keyframes lang-hint-bounce {
  0%, 100% {
    transform: translateY(0) rotate(45deg);
  }
  50% {
    transform: translateY(-3px) rotate(45deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .lang-hint-arrow {
    animation: none;
  }
}

.lang-hint-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.lang-hint-zh,
.lang-hint-en {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.38;
}

.lang-hint-zh {
  font-weight: 700;
  color: #ffe59e;
}

.lang-hint-en {
  font-size: 11.5px;
  color: #e4eccf;
}

.lang-hint-close {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: rgba(255, 224, 154, 0.14);
  color: #ffe59e;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  touch-action: manipulation;
}

.lang-hint-close:hover {
  background: rgba(255, 224, 154, 0.26);
}

.lang-hint-close:focus-visible {
  outline: 2px solid #f7db88;
  outline-offset: 2px;
}

@media (max-width: 660px) {
  .lobby-topbar {
    padding: max(10px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 10px
      max(16px, env(safe-area-inset-left));
  }

  .topbar-actions {
    width: 100%;
    flex-wrap: nowrap;
    justify-content: space-between;
    gap: 8px;
  }

  .lobby-topbar .toolbar-divider {
    display: none;
  }

  .topbar-utility-group {
    gap: 6px;
  }

  .topbar-settings-btn {
    width: 36px;
    height: 36px;
    min-width: 36px;
    min-height: 36px;
    padding: 0;
  }

  .topbar-settings-label {
    display: none;
  }

  .lang-hint-arrow {
    right: 12px;
  }
}

@media (max-width: 380px) {
  .topbar-lb-btn,
  .topbar-logout-btn {
    font-size: 12.5px;
    padding: 0.4em 0.72em;
  }

  .topbar-lb-btn .pvz-sprite-icon {
    width: 18px;
    height: 18px;
  }
}

.lobby-main {
  flex: 1;
  width: min(980px, 100%);
  margin: 0 auto;
  padding: 20px max(16px, env(safe-area-inset-right)) 40px max(16px, env(safe-area-inset-left));
  display: flex;
  flex-direction: column;
}

.lobby-loading {
  margin: 40px auto;
  text-align: center;
}

.hero-header {
  text-align: center;
  margin: 8px 0 22px;
}

.hero-title {
  font-size: clamp(30px, 5.4vw, 46px);
  line-height: 1.15;
}

.hero-logo-img {
  display: block;
  max-width: min(440px, 86vw);
  max-height: 148px;
  width: auto;
  height: auto;
  margin: 0 auto;
  object-fit: contain;
  filter: drop-shadow(0 8px 20px rgba(8, 12, 8, 0.55));
}

.hero-subtitle {
  margin: 10px 0 0;
  font-size: clamp(12.5px, 3vw, 14px);
  font-weight: 500;
  letter-spacing: 0.04em;
  color: rgba(246, 238, 214, 0.82);
  text-shadow: 0 1px 6px rgba(8, 12, 8, 0.72);
}

.home-login-card {
  width: min(440px, 100%);
  margin: 0 auto;
}

.auth-card:hover {
  transform: none;
}

.home-login-title {
  font-size: 24px;
  text-align: center;
  margin-bottom: 16px;
}

.entry-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
}

.entry-card h2,
.entry-card h3 {
  font-size: 22px;
}

.card-desc {
  margin: 0;
  color: #eae2c9;
  font-size: 14.5px;
  line-height: 1.58;
  flex: 1;
}

.card-cta {
  width: 100%;
}

.sandbox-footer {
  margin-top: 24px;
  text-align: center;
}

.home-alt-links {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.discreet-link-btn {
  background: none;
  border: 0;
  padding: 0;
  font-family: inherit;
  line-height: inherit;
  cursor: pointer;
}

.sandbox-discreet-link {
  color: rgba(242, 232, 202, 0.8);
  font-size: 13px;
  text-decoration: underline;
  text-underline-offset: 3px;
  text-shadow: 0 1px 4px rgba(8, 12, 8, 0.7);
}

.sandbox-discreet-link:hover {
  color: #ffe09a;
}

.discreet-link-btn:focus-visible,
.text-link-btn:focus-visible {
  outline: 2px solid #f7db88;
  outline-offset: 3px;
  border-radius: 4px;
}

.auth-form-wrap {
  width: min(460px, 100%);
  margin: 20px auto;
}

.guest-picker-wrap {
  width: min(760px, 100%);
  margin: 12px auto;
}

.guest-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.guest-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;
}

@media (min-width: 720px) {
  .guest-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.pvz-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field-hint {
  display: block;
  margin-top: 4px;
  font-size: 12.5px;
  color: #cdc3a5;
}

.auth-switch {
  margin-top: 14px;
  text-align: center;
}

.text-link-btn {
  background: none;
  border: 0;
  color: #ffe09a;
  font: inherit;
  font-size: 14px;
  text-decoration: underline;
  cursor: pointer;
}

.saves-header {
  display: flex;
  flex-wrap: nowrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  margin-bottom: 20px;
  padding: 16px 22px;
}

.saves-header:hover {
  transform: none;
}

.saves-welcome {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.saves-welcome-eyebrow {
  font-size: 12.5px;
  line-height: 1.3;
  color: #d8cfa8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saves-welcome-title {
  font-size: clamp(20px, 4.4vw, 28px);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-sub {
  color: #cfc5a6;
}

.saves-header-btns {
  flex: 0 0 auto;
}

.create-save-btn {
  white-space: nowrap;
}

@media (max-width: 560px) {
  .saves-header {
    padding: 14px 16px;
    gap: 10px;
  }

  .create-save-btn {
    min-height: 40px;
    padding: 0.45em 0.9em;
    font-size: 14px;
    border-radius: 9px;
  }
}

.saves-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;
}

@media (min-width: 720px) {
  .saves-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.save-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-left: 28px;
}

.save-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 5px;
  border-radius: 0 4px 4px 0;
  background: #78cc3d;
  box-shadow: 0 0 12px rgba(120, 204, 61, 0.35);
}

.save-card.origin-full::before {
  background: #f5bd38;
  box-shadow: 0 0 12px rgba(245, 189, 56, 0.38);
}

.save-card-top {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.save-name {
  font-size: 21px;
  overflow-wrap: anywhere;
}

.save-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.save-meta-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(12, 18, 11, 0.48);
  border: 1px solid rgba(255, 224, 154, 0.14);
  font-size: 13.5px;
}

.save-meta-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.meta-label {
  color: #cfc5a6;
  flex-shrink: 0;
}

.meta-val {
  text-align: right;
  color: #fff4d6;
  font-weight: 500;
}

.save-card-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: auto;
}

.load-btn {
  flex: 1;
}

.more-menu-wrap {
  position: relative;
}

.more-dropdown {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  min-width: 170px;
  z-index: 30;
  background: rgba(24, 32, 22, 0.96);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 224, 154, 0.34);
  border-radius: 10px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.dropdown-item {
  width: 100%;
  min-height: 42px;
  padding: 9px 14px;
  text-align: left;
  background: transparent;
  border: 0;
  color: #f6ebd0;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.dropdown-item:hover {
  background: rgba(255, 224, 154, 0.14);
}

.dropdown-item.danger {
  color: #ff9c92;
}

.empty-saves-panel {
  text-align: center;
  padding: 36px 20px;
}

.modal-head {
  display: flex;
  flex-wrap: nowrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.modal-head .pvz-title {
  min-width: 0;
  font-size: clamp(18px, 4.6vw, 22px);
}

.origin-picker-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

@media (min-width: 540px) {
  .origin-picker-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.origin-option-card {
  text-align: left;
  padding: 12px;
  border-radius: 8px;
  border: 2px solid #756754;
  background: rgba(22, 19, 25, 0.72);
  color: #f6ebd0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  cursor: pointer;
}

.origin-option-card.selected {
  border-color: #a8d967;
  background: rgba(58, 92, 37, 0.72);
}

.origin-option-card small {
  color: #dcd2b4;
  line-height: 1.4;
}

.modal-footer-btns {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.backups-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.backup-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(20, 18, 24, 0.65);
  border: 1px solid rgba(255, 224, 154, 0.18);
}

.stack-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
