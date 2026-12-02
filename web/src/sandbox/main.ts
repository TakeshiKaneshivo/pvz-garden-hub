import { createApp } from 'vue';
import SandboxApp from './SandboxApp.vue';
import '../styles/pvz-theme.css';
import '../styles/player-stage.css';
import { unregisterLegacyServiceWorkers } from '../lib/sw-cleanup';
import { initThemeSprites } from '../lib/assets-loader';
import { installPageMetaSync } from '../lib/page-meta';

installPageMetaSync();
void unregisterLegacyServiceWorkers();
void initThemeSprites();

createApp(SandboxApp).mount('#app');
