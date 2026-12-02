import type { ModeKey, OriginType, ScoreUnit } from './api';
import type { LangCode } from './prefs';

export interface ModeMeta {
  key: ModeKey;
  unit: ScoreUnit;
  gameModeId: number;
}

export const ENDLESS_MODES: ModeMeta[] = [
  { key: 'survival_pool', unit: 'flags', gameModeId: 13 },
  { key: 'survival_day', unit: 'flags', gameModeId: 11 },
  { key: 'survival_night', unit: 'flags', gameModeId: 12 },
  { key: 'survival_fog', unit: 'flags', gameModeId: 14 },
  { key: 'survival_roof', unit: 'flags', gameModeId: 15 },
  { key: 'vasebreaker_endless', unit: 'streak', gameModeId: 60 },
  { key: 'izombie_endless', unit: 'streak', gameModeId: 70 },
];

export const SURVIVAL_ENDLESS_MODES: ModeMeta[] = [
  { key: 'survival_day', unit: 'flags', gameModeId: 11 },
  { key: 'survival_night', unit: 'flags', gameModeId: 12 },
  { key: 'survival_pool', unit: 'flags', gameModeId: 13 },
  { key: 'survival_fog', unit: 'flags', gameModeId: 14 },
  { key: 'survival_roof', unit: 'flags', gameModeId: 15 },
];

export const PUZZLE_ENDLESS_MODES: ModeMeta[] = [
  { key: 'vasebreaker_endless', unit: 'streak', gameModeId: 60 },
  { key: 'izombie_endless', unit: 'streak', gameModeId: 70 },
];

const MESSAGES = {
  zh: {
    siteTitle: '植物大战僵尸',
    siteSubtitle: '原版玩法 · 云端多存档 · 无尽排行榜',
    heroBadgeClassic: '原版玩法',
    heroBadgeCloud: '云端多存档',
    heroBadgeRank: '无尽排行榜',
    settings: '设置',
    leaderboard: '无尽排行榜',
    logout: '退出登录',
    backLobby: '返回大厅',
    backHome: '返回首页',
    login: '登录',
    register: '注册',
    guestCardTitle: '游客（不保存进度）',
    guestCardDesc: '无需账号，即点即玩，进度仅保存在当前页面内存中，刷新或关闭后自动清空。',
    loginCardDesc: '登录已有账号，管理多个云端存档并同步冒险或无尽进度。',
    registerCardDesc: '注册新账号，免费创建多个云端存档并参与全站无尽排行榜。',
    guestDiscreetLink: '游客体验（不保存进度，不计入榜单）',
    sandboxDiscreetLink: '沙盒练习（支持修改器，不保存进度，不计入榜单）',
    username: '用户名',
    usernameHint: '3-24 位字母、数字、下划线或短横线',
    displayName: '显示昵称',
    password: '密码',
    passwordHint: '至少 6 位字符',
    confirmPassword: '确认密码',
    submitting: '提交中…',
    noAccountRegister: '还没有账号？去注册',
    hasAccountLogin: '已有账号？去登录',
    guestPickerTitle: '选择游客体验模式',
    guestFromZeroTitle: '从零体验',
    guestFromZeroDesc: '从冒险模式 1-1 开始体验原汁原味的解锁过程。',
    guestFullUnlockTitle: '全解锁体验',
    guestFullUnlockDesc: '直接解锁全部植物、关卡、商店升级与五大无尽模式，规则与原版一致。',
    guestStartPlay: '开始游玩',
    lobbyWelcome: '欢迎回来',
    createSave: '+ 创建存档',
    emptySaves: '还没有云端存档，点击上方「+ 创建存档」开始吧！',
    loadGame: '加载游戏',
    moreActions: '更多',
    rename: '重命名',
    backups: '版本备份 / 恢复',
    deleteSave: '删除存档',
    originFromZero: '从零创建',
    originFullUnlock: '全解锁创建',
    syncSynced: '云端已保存',
    syncSyncing: '正在同步…',
    syncPending: '存在未上传修改',
    lastSavedAt: '上次保存',
    recentProgress: '最近进度',
    noProgressYet: '尚未进入关卡（新存档）',
    createSaveModalTitle: '创建新存档',
    saveNameLabel: '存档名称',
    saveNamePlaceholder: '例如：主线存档 / 泳池无尽冲榜',
    originTypeLabel: '创建方式（创建后不可更改）',
    fromZeroRuleDesc: '从冒险 1-1 起步，正常阳光、冷却、战斗与成就解锁。',
    fullUnlockRuleDesc: '解锁全部植物、关卡、商店升级与无尽模式；正常阳光/冷却/战斗规则，0 无尽纪录，不自动授予成就。',
    create: '创建',
    cancel: '取消',
    confirm: '确认',
    close: '关闭',
    renameSaveTitle: '重命名存档',
    deleteConfirmTitle: '确认删除存档？',
    deleteConfirmBody: '删除后将永久移除该存档及历史备份，但删除后将保留该存档已提交的排行榜成绩。',
    backupsTitle: '存档版本备份与恢复',
    backupsEmpty: '暂无历史备份版本。',
    restoreVersion: '恢复此版本',
    restoreSuccess: '已恢复到所选备份版本！',
    revisionLabel: '版本',
    pendingLoadTitle: '检测到未上传的本地修改',
    pendingLoadBody: '该存档在当前浏览器中有尚未同步到云端的离线修改（上次本地保存：{time}）。请选择处理方式：',
    retryUploadThenLoad: '重试上传后加载',
    resumeLocalPending: '继续使用本地未上传进度',
    discardLocalLoadCloud: '丢弃本地修改并加载云端版本',
    pendingLogoutTitle: '存在未上传的本地修改',
    pendingLogoutBody: '当前账号仍有未上传到云端的离线修改，直接退出可能影响跨设备同步。请选择：',
    retrySyncBeforeLogout: '立即同步并退出',
    keepLocalAndLogout: '保留本地队列（下次登录此账号继续）并退出',
    discardLocalAndLogout: '丢弃本地修改并退出',
    settingsTitle: '设置与操作说明',
    quickActionsTitle: '游戏操作',
    preferencesTitle: '偏好设置',
    languageLabel: '界面与游戏语言',
    langZh: '简体中文',
    langEn: 'English',
    inGameLangNote: '在游戏内切换语言后，需要保存并返回大厅（或重新启动游戏）后生效。',
    saveAndSwitchLang: '保存并返回大厅以应用语言',
    restartGuestLang: '重新加载游戏以应用语言',
    musicVolume: '背景音乐音量',
    sfxVolume: '游戏音效音量',
    shortcutsTitle: '快捷键',
    shortcutKey: '按键',
    shortcutAction: '用途',
    shortcutFirstNine: '从左到右选择第 1–9 个卡槽',
    shortcutTenth: '选择第 10 个卡槽（如有）',
    shortcutSpace: '空格',
    shortcutPause: '打开暂停界面',
    shortcutCancel: '取消手持的卡片或工具',
    shortcutNote: '再按同一数字键可放回手上的卡片。数字键适用于有固定卡槽的冒险和生存战斗，也可在「我是僵尸」中选择僵尸卡。先点击游戏画面获得焦点。使用数字小键盘时，请开启 Num Lock。',
    controlsHelpTitle: '操作说明',
    controlsDesktop: '桌面端：鼠标左键拾取阳光/种植植物/使用铲子；右键或 Esc 取消当前手持植物/铲子；空格键暂停。',
    controlsMobile: '移动端：单指点击拾取阳光，点选植物卡片后再点草坪种植；再次点击原植物卡片或铲子槽即可取消手持。',
    controlsDesktopTitle: '桌面端',
    controlsDesktopPoints: [
      '鼠标左键：拾取阳光、种植植物、使用铲子',
      '鼠标右键或 Esc：取消当前手持植物 / 铲子',
      '空格键：暂停或继续游戏',
    ],
    controlsMobileTitle: '移动端',
    controlsMobilePoints: [
      '单指点击：拾取阳光，点选植物卡片后再点草坪种植',
      '取消手持：再次点击原植物卡片或铲子槽即可放回',
    ],
    fullscreenGuideTitle: '手机全屏视野指南',
    fullscreenGuideNote: '提示：游戏内置「选项 → 全屏幕显示」在 iPhone 上受系统限制无效，在 Android 上会隐藏顶部保存栏且可能拉伸画面，建议改用下方方式：',
    fullscreenGuideIos: 'iPhone / iPad：1) 手机横屏并点顶部栏右侧的收起图标（▲）；2) 在 Safari 点底部「分享 ↑ → 添加到主屏幕」，从主屏幕图标打开即可隐藏地址栏和底栏，获得无边框全屏。',
    fullscreenGuideAndroid: 'Android 手机：1) 手机横屏；2) 点顶部栏设置图标（⚙），在弹窗顶部点「网页全屏」隐藏地址栏（保持 4:3 不变形）；3) 再点顶部栏右侧的收起图标（▲）隐藏工具栏，可随时点右上角展开图标（▼）展开保存。',
    fullscreenGuideIosTitle: 'iPhone / iPad（Safari）',
    fullscreenGuideIosSteps: [
      '将手机横屏，并点击顶部栏右侧的收起图标（▲）隐藏工具栏',
      '在 Safari 点击底部「分享 ↑ → 添加到主屏幕」',
      '从主屏幕图标启动，即可隐藏地址栏与底栏获得无边框全屏',
    ],
    fullscreenGuideAndroidTitle: 'Android 手机',
    fullscreenGuideAndroidSteps: [
      '将手机横屏',
      '点击顶部栏设置图标（⚙），在设置弹窗顶部点击「网页全屏」隐藏浏览器地址栏（保持 4:3 不变形）',
      '点击顶部栏右侧的收起图标（▲）隐藏工具栏，需要保存时点击右上角展开图标（▼）即可展开',
    ],
    fullscreenGuideStandalone: '当前已处于主屏幕独立全屏模式，横屏并收起顶部栏（▲）即可获得最大视野！',
    leaderboardTitle: '无尽模式排行榜',
    tabRankings: '全站榜单',
    tabMyHistory: '我的提交历史',
    submitScoreBtn: '提交成绩',
    rankCol: '排名',
    playerCol: '玩家',
    saveOriginCol: '存档来源',
    scoreCol: '成绩',
    timeCol: '提交时间',
    noLeaderboardEntries: '该模式暂无上榜成绩，快来争夺榜首吧！',
    unitFlags: '已完成旗帜数',
    unitStreak: '连续通关数',
    unitFlagsShort: '旗',
    unitStreakShort: '连胜',
    submitModalTitle: '提交无尽成绩到排行榜',
    selectSave: '选择存档',
    selectMode: '选择模式',
    noSubmittableSaves: '当前没有可提交的云端存档纪录（需先在游戏中完成至少 1 旗或 1 关并保存）。',
    confirmSubmitSummary: '确认提交：{mode} · {score} {unit}',
    submitSuccessRank: '成绩提交成功！当前第 {rank} 名。',
    submitDuplicate: '该纪录已提交过，无需重复提交。',
    landscapeSuggestion: '建议横屏游玩，体验更佳（竖屏也可正常操作）',
    dismiss: '知道了',
    guestBanner: '游客模式：进度不会保存',
    saveProgress: '保存进度',
    saveAndExit: '保存并返回大厅',
    cancelAction: '取消手持',
    collapseToolbar: '收起',
    expandToolbar: '工具栏',
    enterFullscreen: '网页全屏',
    exitFullscreen: '退出全屏',
    fullscreenGuideBtn: '全屏指引',
    confirmSaveTitle: '确认保存进度？',
    confirmSaveBody: '将把当前游戏进度同步上传至云端存档「{name}」（若网络异常将自动暂存到本地离线队列）。',
    confirmSaveBtn: '确认保存',
    confirmSaveExitTitle: '确认保存并返回大厅？',
    confirmSaveExitBody: '将保存当前进度到云端存档「{name}」，完成后离开游戏并返回存档大厅。',
    confirmSaveExitBtn: '确认保存并返回',
    confirmGuestExitTitle: '确认返回首页？',
    confirmGuestExitBtn: '确认返回',
    loadingAssets: '正在加载游戏资源…',
    loadingPercent: '加载中 {percent}%',
    startingEngine: '正在启动游戏引擎…',
    savingProgress: '正在保存进度…',
    saveSuccessToast: '进度已保存到云端。',
    saveUnchangedToast: '当前进度与云端一致，无需重复上传。',
    saveFadeoutToast: '关卡结算动画进行中，请稍候 2 秒后再试保存。',
    saveOfflineToast: '网络异常，进度已暂存到本地离线队列，可点击重试同步。',
    saveLocalFailedToast: '浏览器无法暂存进度，请尝试保存到云端。',
    saveSessionExpiredToast: '登录状态已失效，本地进度已暂存，请返回大厅重新登录后同步。',
    retrySync: '重试上传',
    reloadPageBtn: '重新加载',
    loadingText: '加载中…',
    okBtn: '确定',
    newRecordToast: '检测到新纪录：{mode} {score} {unit}，是否立即提交到排行榜？',
    confirmSubmitNow: '确认提交',
    later: '稍后',
    conflictTitle: '检测到云端存档冲突',
    conflictBody: '云端已有更新版本（版本 r{rev}，保存于 {time}）。请选择如何处理当前本地进度：',
    conflictKeepCloud: '保留云端（放弃本次本地修改）',
    conflictOverwriteCloud: '本地覆盖云端（云端旧版本将留在备份中）',
    conflictKeepBoth: '保留双方（为本地进度新建冲突副本）',
    conflictResolvedCloud: '已切换为保留云端版本。',
    conflictResolvedOverwrite: '已用本地进度覆盖云端版本。',
    conflictResolvedCopy: '已另存为冲突副本：{name}',
    exitConfirmGuest: '确定返回首页吗？游客模式进度不会被保存。',
    sandboxTitle: '沙盒练习模式',
    sandboxNote: '沙盒练习模式：支持 1-1～5-10 冒险跳关与战斗内修改器（阳光、金币、调速、免费种植、无限阳光、无冷却、治疗植物、清除/减速僵尸），不保存云端进度，不计入排行榜。',
    sandboxPanelBtn: '沙盒工具',
    sandboxLevelBtn: '切换冒险关卡',
    sandboxSun: '阳光',
    sandboxCoins: '金币',
    sandboxApply: '应用',
    sandboxFreePlant: '免费种植',
    sandboxSpeed: '游戏速度',
    sandboxSpeedSlow: '慢速',
    sandboxSpeedNormal: '正常',
    sandboxSpeedFast: '加速',
    sandboxHeal: '治疗全部植物',
    sandboxClearZombies: '清除场上僵尸',
    sandboxInfiniteSun: '无限阳光',
    sandboxInstantRecharge: '无冷却种植',
    sandboxChillZombies: '减速僵尸',
    sandboxInBoardHintTitle: '战斗修改器（进入关卡后可用）',
    sandboxInBoardHintBody: '当前位于主菜单，请先进入任意关卡草坪画面，再点击顶部「沙盒工具」即可使用以下修改器：',
    sandboxModifierPreview: [
      '自定义阳光与金币数量',
      '游戏速度调节（慢速 / 正常 / 加速）',
      '免费种植、无限阳光、无冷却种植',
      '一键治疗全部植物、清除僵尸、减速僵尸',
    ],
    sandboxLevelJump: '跳转到冒险关卡',
    sandboxJumpBtn: '跳转',
    modeLabels: {
      survival_pool: '生存无尽：泳池',
      survival_day: '生存无尽：白天',
      survival_night: '生存无尽：夜晚',
      survival_fog: '生存无尽：浓雾',
      survival_roof: '生存无尽：屋顶',
      vasebreaker_endless: '砸罐子无尽',
      izombie_endless: '我是僵尸无尽',
    } as Record<ModeKey, string>,
    modeShortLabels: {
      survival_day: '白天',
      survival_night: '夜晚',
      survival_pool: '泳池',
      survival_fog: '浓雾',
      survival_roof: '屋顶',
      vasebreaker_endless: '砸罐子',
      izombie_endless: '我是僵尸',
    } as Record<ModeKey, string>,
    lbGroupSurvival: '生存无尽',
    lbGroupSurvivalSub: '按已完成旗帜数排名',
    lbGroupPuzzle: '砸罐子 & 我是僵尸无尽',
    lbGroupPuzzleSub: '按连续通关数排名',
    howToFullscreenBtn: '如何全屏',
    enterFullscreenNow: '立即进入网页全屏',
    langHintZh: '可在此切换界面与游戏语言',
    langHintEn: 'Switch UI & game language here',
  },
  en: {
    siteTitle: 'Plants vs. Zombies',
    siteSubtitle: 'Classic GOTY · Cloud Saves · Endless Rankings',
    heroBadgeClassic: 'Classic GOTY',
    heroBadgeCloud: 'Cloud Saves',
    heroBadgeRank: 'Endless Rankings',
    settings: 'Settings',
    leaderboard: 'Endless Leaderboard',
    logout: 'Log Out',
    backLobby: 'Back to Lobby',
    backHome: 'Back to Home',
    login: 'Log In',
    register: 'Register',
    guestCardTitle: 'Guest (Progress Not Saved)',
    guestCardDesc: 'Play immediately without an account. Progress stays in memory only and resets on refresh or close.',
    loginCardDesc: 'Sign in to access your cloud save slots and resume Adventure or Endless runs.',
    registerCardDesc: 'Create a free account to keep cloud saves and submit scores to the Endless Leaderboard.',
    guestDiscreetLink: 'Guest Trial (No saves, unranked)',
    sandboxDiscreetLink: 'Sandbox Practice (Modifiers, no saves, unranked)',
    username: 'Username',
    usernameHint: '3-24 chars: letters, digits, _ or -',
    displayName: 'Display Name',
    password: 'Password',
    passwordHint: 'At least 6 characters',
    confirmPassword: 'Confirm Password',
    submitting: 'Submitting…',
    noAccountRegister: 'Need an account? Register',
    hasAccountLogin: 'Already have an account? Log In',
    guestPickerTitle: 'Choose Guest Mode',
    guestFromZeroTitle: 'Start from Scratch',
    guestFromZeroDesc: 'Begin at Adventure 1-1 and experience the original progression.',
    guestFullUnlockTitle: 'Full Unlock Trial',
    guestFullUnlockDesc: 'Unlock all plants, modes, shop upgrades, and all 5 Survival Endless stages with authentic combat rules.',
    guestStartPlay: 'Play Now',
    lobbyWelcome: 'Welcome back',
    createSave: '+ New Save',
    emptySaves: 'No cloud saves yet. Click "+ New Save" above to create one!',
    loadGame: 'Load Game',
    moreActions: 'More',
    rename: 'Rename',
    backups: 'Backups & Restore',
    deleteSave: 'Delete Save',
    originFromZero: 'From Zero',
    originFullUnlock: 'Full Unlock',
    syncSynced: 'Cloud Synced',
    syncSyncing: 'Syncing…',
    syncPending: 'Unsynced Local Edits',
    lastSavedAt: 'Last Saved',
    recentProgress: 'Recent Progress',
    noProgressYet: 'Not started yet (New Save)',
    createSaveModalTitle: 'Create New Save',
    saveNameLabel: 'Save Name',
    saveNamePlaceholder: 'e.g. Main Campaign / Pool Endless',
    originTypeLabel: 'Starting Mode (Immutable after creation)',
    fromZeroRuleDesc: 'Starts at Adventure 1-1 with standard sun, cooldowns, combat, and achievements.',
    fullUnlockRuleDesc: 'Unlocks all plants, stages, shop upgrades, and Endless modes. Standard sun/cooldown/combat, 0 endless records, no auto-achievements.',
    create: 'Create',
    cancel: 'Cancel',
    confirm: 'Confirm',
    close: 'Close',
    renameSaveTitle: 'Rename Save',
    deleteConfirmTitle: 'Delete Save?',
    deleteConfirmBody: 'This permanently deletes the save and its backups, while previously submitted leaderboard records from this save will be preserved.',
    backupsTitle: 'Save Backups & Restore',
    backupsEmpty: 'No backup versions available yet.',
    restoreVersion: 'Restore',
    restoreSuccess: 'Restored selected backup version!',
    revisionLabel: 'Rev',
    pendingLoadTitle: 'Unsynced Local Edits Found',
    pendingLoadBody: 'This save has local changes not yet uploaded to the cloud (saved locally at {time}). How would you like to proceed?',
    retryUploadThenLoad: 'Retry Upload & Load',
    resumeLocalPending: 'Resume Local Unsynced Progress',
    discardLocalLoadCloud: 'Discard Local Edits & Load Cloud',
    pendingLogoutTitle: 'Unsynced Local Changes',
    pendingLogoutBody: 'You still have offline changes queued for this account. Choose how to proceed before logging out:',
    retrySyncBeforeLogout: 'Sync Now & Log Out',
    keepLocalAndLogout: 'Keep Local Queue for Next Login & Log Out',
    discardLocalAndLogout: 'Discard Local Changes & Log Out',
    settingsTitle: 'Settings & Controls',
    quickActionsTitle: 'Game Actions',
    preferencesTitle: 'Preferences',
    languageLabel: 'UI & Game Language',
    langZh: '简体中文',
    langEn: 'English',
    inGameLangNote: 'Changing language mid-game requires saving and returning to the lobby (or restarting the session).',
    saveAndSwitchLang: 'Save & Return to Lobby to Apply',
    restartGuestLang: 'Restart Session to Apply Language',
    musicVolume: 'Music Volume',
    sfxVolume: 'SFX Volume',
    shortcutsTitle: 'Keyboard Shortcuts',
    shortcutKey: 'Key',
    shortcutAction: 'Action',
    shortcutFirstNine: 'Select slots 1–9 from left to right',
    shortcutTenth: 'Select slot 10 (if available)',
    shortcutSpace: 'Space',
    shortcutPause: 'Open the pause menu',
    shortcutCancel: 'Put back the held card or tool',
    shortcutNote: 'Press the same number again to put the held card back. Number keys work in Adventure and Survival battles with fixed slots, and select zombie cards in I, Zombie. Click the game screen to focus it. Turn on Num Lock to use the numeric keypad.',
    controlsHelpTitle: 'Controls Guide',
    controlsDesktop: 'Desktop: Left-click to collect sun, plant, or shovel; Right-click or Esc to cancel held item; Space to pause.',
    controlsMobile: 'Mobile: Tap sun to collect, tap a seed packet then tap the lawn to plant; tap the original seed packet or shovel slot again to cancel.',
    controlsDesktopTitle: 'Desktop',
    controlsDesktopPoints: [
      'Left-click: Collect sun, plant seeds, or use the shovel',
      'Right-click or Esc: Drop held seed packet or shovel',
      'Space: Pause or resume the game',
    ],
    controlsMobileTitle: 'Mobile',
    controlsMobilePoints: [
      'Single tap: Collect sun, tap a seed packet then tap the lawn to plant',
      'Cancel held item: Tap the original seed packet or shovel slot again to put it back',
    ],
    fullscreenGuideTitle: 'Mobile Fullscreen Guide',
    fullscreenGuideNote: 'Note: The in-game "Full Screen" checkbox does not work on iPhone and hides the save toolbar (or stretches 4:3) on Android. Use the recommended method below:',
    fullscreenGuideIos: 'iPhone / iPad: 1) Rotate to landscape and tap the collapse icon (▲) on the top toolbar; 2) In Safari tap "Share → Add to Home Screen" and launch from the icon for true borderless fullscreen.',
    fullscreenGuideAndroid: 'Android: 1) Rotate to landscape; 2) Tap Settings (⚙) and tap "Fullscreen" in the modal header to hide browser bars (keeps 4:3); 3) Tap the collapse icon (▲) to hide the toolbar—tap the top-right expand icon (▼) anytime to save.',
    fullscreenGuideIosTitle: 'iPhone / iPad (Safari)',
    fullscreenGuideIosSteps: [
      'Rotate to landscape and tap the collapse icon (▲) on the top toolbar',
      'In Safari, tap "Share → Add to Home Screen"',
      'Launch from the Home Screen icon for true borderless fullscreen',
    ],
    fullscreenGuideAndroidTitle: 'Android',
    fullscreenGuideAndroidSteps: [
      'Rotate your phone to landscape',
      'Tap Settings (⚙) on the top toolbar, then tap "Fullscreen" in the modal header to hide browser bars (keeps 4:3)',
      'Tap the collapse icon (▲) to hide the toolbar—tap the top-right expand icon (▼) anytime to expand and save',
    ],
    fullscreenGuideStandalone: 'Running in standalone fullscreen mode! Rotate to landscape and collapse the toolbar (▲) for maximum view.',
    leaderboardTitle: 'Endless Leaderboard',
    tabRankings: 'Rankings',
    tabMyHistory: 'My Submissions',
    submitScoreBtn: 'Submit Score',
    rankCol: 'Rank',
    playerCol: 'Player',
    saveOriginCol: 'Origin',
    scoreCol: 'Score',
    timeCol: 'Submitted',
    noLeaderboardEntries: 'No entries yet for this mode.',
    unitFlags: 'Flags Completed',
    unitStreak: 'Win Streak',
    unitFlagsShort: 'Flags',
    unitStreakShort: 'Streak',
    submitModalTitle: 'Submit Endless Score',
    selectSave: 'Select Save',
    selectMode: 'Select Mode',
    noSubmittableSaves: 'No submittable cloud records found yet (complete at least 1 flag/level and save first).',
    confirmSubmitSummary: 'Confirm submission: {mode} · {score} {unit}',
    submitSuccessRank: 'Score submitted! Current rank: #{rank}.',
    submitDuplicate: 'This exact record was already submitted.',
    landscapeSuggestion: 'Landscape orientation is recommended for the best experience (portrait still works).',
    dismiss: 'Dismiss',
    guestBanner: 'Guest Mode: Progress Will Not Be Saved',
    saveProgress: 'Save Progress',
    saveAndExit: 'Save & Lobby',
    cancelAction: 'Drop Held',
    collapseToolbar: 'Hide',
    expandToolbar: 'Toolbar',
    enterFullscreen: 'Fullscreen',
    exitFullscreen: 'Exit Fullscreen',
    fullscreenGuideBtn: 'Fullscreen Tip',
    confirmSaveTitle: 'Save Progress?',
    confirmSaveBody: 'Upload your current progress to cloud save "{name}" (or queue locally if offline).',
    confirmSaveBtn: 'Confirm Save',
    confirmSaveExitTitle: 'Save & Return to Lobby?',
    confirmSaveExitBody: 'Save your progress to "{name}" and exit back to the save lobby.',
    confirmSaveExitBtn: 'Save & Exit',
    confirmGuestExitTitle: 'Return to Home?',
    confirmGuestExitBtn: 'Return Home',
    loadingAssets: 'Loading game assets…',
    loadingPercent: 'Loading {percent}%',
    startingEngine: 'Starting engine…',
    savingProgress: 'Saving progress…',
    saveSuccessToast: 'Progress saved to cloud.',
    saveUnchangedToast: 'Progress already matches cloud.',
    saveFadeoutToast: 'Level victory sequence is playing. Please retry saving in 2 seconds.',
    saveOfflineToast: 'Network error. Progress saved locally in offline queue — retry when online.',
    saveLocalFailedToast: 'The browser could not store your progress locally. Try saving to the cloud.',
    saveSessionExpiredToast: 'Session expired. Progress is saved locally — return to the lobby and log in again to sync.',
    retrySync: 'Retry Upload',
    reloadPageBtn: 'Reload',
    loadingText: 'Loading…',
    okBtn: 'OK',
    newRecordToast: 'New record detected: {mode} {score} {unit}. Submit to leaderboard now?',
    confirmSubmitNow: 'Submit Now',
    later: 'Later',
    conflictTitle: 'Cloud Save Conflict',
    conflictBody: 'The cloud save has a newer version (Rev {rev}, saved {time}). Choose how to resolve:',
    conflictKeepCloud: 'Keep Cloud (Discard Local)',
    conflictOverwriteCloud: 'Overwrite Cloud with Local (Old cloud kept in backups)',
    conflictKeepBoth: 'Keep Both (Create Conflict Copy)',
    conflictResolvedCloud: 'Kept cloud version.',
    conflictResolvedOverwrite: 'Overwrote cloud version with local progress.',
    conflictResolvedCopy: 'Saved conflict copy: {name}',
    exitConfirmGuest: 'Return to home? Guest progress will not be saved.',
    sandboxTitle: 'Sandbox Practice Mode',
    sandboxNote: 'Sandbox Practice: Jump to Adventure 1-1–5-10 and use in-battle modifiers (sun, coins, speed, free planting, infinite sun, instant recharge, heal plants, clear/chill zombies). No cloud saves or leaderboard records.',
    sandboxPanelBtn: 'Sandbox Tools',
    sandboxLevelBtn: 'Adventure Stage',
    sandboxSun: 'Sun',
    sandboxCoins: 'Coins',
    sandboxApply: 'Apply',
    sandboxFreePlant: 'Free Planting',
    sandboxSpeed: 'Game Speed',
    sandboxSpeedSlow: 'Slow',
    sandboxSpeedNormal: 'Normal',
    sandboxSpeedFast: 'Fast',
    sandboxHeal: 'Heal All Plants',
    sandboxClearZombies: 'Clear Zombies',
    sandboxInfiniteSun: 'Infinite Sun',
    sandboxInstantRecharge: 'Instant Recharge',
    sandboxChillZombies: 'Chill Zombies',
    sandboxInBoardHintTitle: 'Battle Modifiers (Available Inside a Level)',
    sandboxInBoardHintBody: 'You are on the Main Menu. Enter any level on the lawn, then open "Sandbox Tools" again to unlock these modifiers:',
    sandboxModifierPreview: [
      'Edit Sun & Coins directly',
      'Game speed control (Slow / Normal / Fast)',
      'Free planting, infinite sun, instant recharge',
      'Heal all plants, clear zombies, chill zombies',
    ],
    sandboxLevelJump: 'Jump to Adventure Stage',
    sandboxJumpBtn: 'Go',
    modeLabels: {
      survival_pool: 'Survival: Pool (Endless)',
      survival_day: 'Survival: Day (Endless)',
      survival_night: 'Survival: Night (Endless)',
      survival_fog: 'Survival: Fog (Endless)',
      survival_roof: 'Survival: Roof (Endless)',
      vasebreaker_endless: 'Vasebreaker Endless',
      izombie_endless: 'I, Zombie Endless',
    } as Record<ModeKey, string>,
    modeShortLabels: {
      survival_day: 'Day',
      survival_night: 'Night',
      survival_pool: 'Pool',
      survival_fog: 'Fog',
      survival_roof: 'Roof',
      vasebreaker_endless: 'Vasebreaker',
      izombie_endless: 'I, Zombie',
    } as Record<ModeKey, string>,
    lbGroupSurvival: 'Survival Endless',
    lbGroupSurvivalSub: 'Ranked by flags completed',
    lbGroupPuzzle: 'Vasebreaker & I, Zombie Endless',
    lbGroupPuzzleSub: 'Ranked by win streak',
    howToFullscreenBtn: 'How to Fullscreen',
    enterFullscreenNow: 'Enter Fullscreen Now',
    langHintZh: '可在此切换界面与游戏语言',
    langHintEn: 'Switch UI & game language here',
  },
} as const;

export function t(lang: LangCode) {
  return MESSAGES[lang];
}

export function formatModeLabel(lang: LangCode, modeKey: ModeKey): string {
  return MESSAGES[lang].modeLabels[modeKey] || modeKey;
}

export function formatModeShortLabel(lang: LangCode, modeKey: ModeKey): string {
  return MESSAGES[lang].modeShortLabels[modeKey] || modeKey;
}

export function formatUnitLabel(lang: LangCode, unit: ScoreUnit, short = false): string {
  const dict = MESSAGES[lang];
  if (unit === 'flags') return short ? dict.unitFlagsShort : dict.unitFlags;
  return short ? dict.unitStreakShort : dict.unitStreak;
}

export function formatOriginLabel(lang: LangCode, origin?: OriginType | null): string {
  const dict = MESSAGES[lang];
  return origin === 'full_unlock' ? dict.originFullUnlock : dict.originFromZero;
}

export function formatLocalDateTime(iso: string | null | undefined, lang: LangCode): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatAdventureStage(level: number): string {
  const clamped = Math.max(1, Math.min(50, Math.floor(level)));
  const area = Math.floor((clamped - 1) / 10) + 1;
  const stage = ((clamped - 1) % 10) + 1;
  return `${area}-${stage}`;
}

export function formatSaveSummary(
  lang: LangCode,
  summaryMode: string | null | undefined,
  summaryProgress: Record<string, unknown> | null | undefined
): string {
  const dict = MESSAGES[lang];
  if (!summaryMode && !summaryProgress) {
    return dict.noProgressYet;
  }

  const prog = summaryProgress ?? {};
  const level =
    typeof prog.adventureLevel === 'number'
      ? prog.adventureLevel
      : typeof prog.level === 'number'
        ? prog.level
        : undefined;
  const flags =
    typeof prog.flagsCompleted === 'number'
      ? prog.flagsCompleted
      : typeof prog.flags === 'number'
        ? prog.flags
        : undefined;
  const wave =
    typeof prog.currentWave === 'number'
      ? prog.currentWave
      : typeof prog.wave === 'number'
        ? prog.wave
        : undefined;
  const streak = typeof prog.streak === 'number' ? prog.streak : undefined;
  const stage =
    typeof prog.survivalStage === 'number'
      ? prog.survivalStage
      : typeof prog.stage === 'number'
        ? prog.stage
        : undefined;
  const inProgress = prog.inProgress === true;
  const modeKey = summaryMode as ModeKey | undefined;

  if (modeKey && modeKey in dict.modeLabels) {
    const label = dict.modeLabels[modeKey];
    if (flags !== undefined) {
      return lang === 'zh'
        ? `${label} · 已完成 ${flags} 旗${wave !== undefined ? `（第 ${wave} 波）` : ''}`
        : `${label} · ${flags} flags${wave !== undefined ? ` (Wave ${wave})` : ''}`;
    }
    if (streak !== undefined) {
      return lang === 'zh'
        ? `${label} · ${streak} 连胜`
        : `${label} · ${streak} streak`;
    }
    if (stage !== undefined) {
      return lang === 'zh'
        ? `${label} · 第 ${stage + 1} 关`
        : `${label} · Stage ${stage + 1}`;
    }
    return label;
  }

  if (summaryMode === 'adventure' || (!summaryMode && level !== undefined)) {
    const stageStr = level !== undefined ? formatAdventureStage(level) : '';
    const waveNote =
      inProgress && wave !== undefined && wave > 0
        ? lang === 'zh'
          ? `（第 ${wave} 波）`
          : ` (Wave ${wave})`
        : '';
    return lang === 'zh'
      ? `冒险模式 ${stageStr}${waveNote}`.trim()
      : `Adventure ${stageStr}${waveNote}`.trim();
  }

  if (summaryMode === 'survival') {
    return lang === 'zh'
      ? `生存模式${flags !== undefined ? ` · ${flags} 旗` : ''}`
      : `Survival${flags !== undefined ? ` · ${flags} flags` : ''}`;
  }

  if (summaryMode === 'minigames' || summaryMode === 'minigame') {
    return lang === 'zh' ? '小游戏模式' : 'Mini-Games';
  }

  if (summaryMode === 'vasebreaker') {
    return lang === 'zh' ? '砸罐子' : 'Vasebreaker';
  }

  if (summaryMode === 'izombie') {
    return lang === 'zh' ? '我是僵尸' : 'I, Zombie';
  }

  if (summaryMode === 'puzzle') {
    return lang === 'zh' ? '益智模式' : 'Puzzle Mode';
  }

  if (summaryMode === 'zen_garden') {
    return lang === 'zh' ? '禅境花园' : 'Zen Garden';
  }

  if (summaryMode === 'menu') {
    return lang === 'zh' ? '主菜单待命' : 'Main Menu';
  }

  if (summaryMode === 'custom') {
    return lang === 'zh' ? '自定义关卡' : 'Custom Stage';
  }

  return summaryMode || dict.noProgressYet;
}

const API_ERROR_ZH_EXACT: Record<string, string> = {
  'Invalid username or password': '用户名或密码错误',
  'Username and password are required': '请输入用户名和密码',
  'Username must be 3-24 characters of [a-zA-Z0-9_-]': '用户名须为 3-24 位字母、数字、下划线或短横线',
  'Display name must be 1-32 characters': '显示昵称须为 1-32 个字符',
  'Password must be at least 6 characters': '密码至少需要 6 位字符',
  'Password must be at most 128 characters': '密码长度不能超过 128 位',
  'Passwords do not match': '两次输入的密码不一致',
  'Username already exists': '该用户名已被注册',
  'Too many requests, please try again later': '请求过于频繁，请稍后再试',
  'Authentication required': '请先登录后再操作',
  'Save name must be 1-48 characters': '存档名称须为 1-48 个字符',
  "originType must be 'from_zero' or 'full_unlock'": '无效的存档创建方式',
  'Invalid active mode': '无效的游戏模式参数',
  'Save not found': '未找到该存档',
  'Backup not found': '未找到该备份版本',
  'Save snapshot missing on disk': '云端存档文件缺失，请联系管理员',
  'Backup snapshot is missing or unreadable': '备份文件缺失或无法读取',
  'expectedRevision must be an integer unless forceOverwrite is true': '存档版本号参数无效',
  'files must be a map of base64 strings': '存档数据格式无效',
  'Files map must be an object': '存档数据格式无效',
  'Save bundle cannot be empty': '存档内容不能为空',
  'Unsupported users.dat version': '不支持的 users.dat 存档版本',
  'Unsupported user1.dat version': '不支持的 user1.dat 存档版本',
  'Invalid endless records in user1.dat': '存档中的无尽模式纪录格式无效',
  'Invalid or truncated user1.dat': '存档文件 user1.dat 损坏或不完整',
  'Valid saveId and modeKey are required': '存档或模式参数无效',
  'No positive endless record to submit for this mode': '该模式暂无可提交的无尽成绩',
  'API route not found': '接口不存在',
  'Internal server error': '服务器内部错误，请稍后重试',
};

export function translateApiError(
  err: unknown,
  lang: LangCode,
  fallback?: { zh: string; en: string }
): string {
  const raw =
    typeof err === 'string' ? err : err instanceof Error ? err.message : '';
  if (!raw) {
    return fallback
      ? fallback[lang]
      : lang === 'zh'
        ? '操作失败，请稍后重试'
        : 'Request failed';
  }

  if (lang === 'en') {
    if (/^(Failed to fetch|Load failed|NetworkError)/i.test(raw)) {
      return 'Network error. Please check your connection and try again.';
    }
    if (raw === 'HTTP 409') {
      return 'Cloud save conflict detected. Please resolve the conflict and try again.';
    }
    return raw;
  }

  const exact = API_ERROR_ZH_EXACT[raw];
  if (exact) return exact;

  const limitMatch = raw.match(/^Save limit reached \(max (\d+)\)$/);
  if (limitMatch) {
    return `已达到存档数量上限（最多 ${limitMatch[1]} 个）`;
  }

  const filesMatch = raw.match(/^Too many files in save bundle \(max (\d+)\)$/);
  if (filesMatch) {
    return `存档文件数量超出上限（最多 ${filesMatch[1]} 个）`;
  }

  if (/^Save bundle exceeds maximum raw size/.test(raw)) {
    return '存档体积超出上限';
  }

  const missingMatch = raw.match(/^Missing or truncated (.+)$/);
  if (missingMatch) {
    return `缺少或不完整的存档文件：${missingMatch[1]}`;
  }

  const versionMatch = raw.match(/^Unsupported (.+) version$/);
  if (versionMatch) {
    return `不支持的 ${versionMatch[1]} 存档版本`;
  }

  const disallowedMatch = raw.match(/^Disallowed save filename: (.+)$/);
  if (disallowedMatch) {
    return `不允许的存档文件名：${disallowedMatch[1]}`;
  }

  const invalidBufMatch = raw.match(/^Invalid buffer for file: (.+)$/);
  if (invalidBufMatch) {
    return `存档文件数据无效：${invalidBufMatch[1]}`;
  }

  if (/^Endless record out of sane bounds/.test(raw)) {
    return '存档中的无尽模式成绩超出合理范围';
  }

  if (/^Invalid leaderboard mode:/.test(raw)) {
    return '无效的排行榜模式';
  }

  if (/^(Failed to fetch|Load failed|NetworkError)/i.test(raw)) {
    return '网络连接异常，请检查网络后重试';
  }

  if (raw === 'HTTP 409') {
    return '检测到云端存档版本冲突，请先解决冲突后再试';
  }

  const httpMatch = raw.match(/^HTTP (\d+)$/);
  if (httpMatch) {
    return `请求失败（HTTP ${httpMatch[1]}）`;
  }

  return raw;
}
