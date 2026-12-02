import { createApp } from 'vue';
import LobbyApp from './LobbyApp.vue';
import '../styles/pvz-theme.css';
import { unregisterLegacyServiceWorkers } from '../lib/sw-cleanup';
import { initThemeSprites } from '../lib/assets-loader';
import { installPageMetaSync } from '../lib/page-meta';

installPageMetaSync();
void unregisterLegacyServiceWorkers();
void initThemeSprites();

createApp(LobbyApp).mount('#app');
