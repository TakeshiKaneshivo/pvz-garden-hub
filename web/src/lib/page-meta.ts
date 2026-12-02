import { watch } from 'vue';
import { prefs } from './prefs';

const ICON_HREF = '/sunflower-icon.png';
const ICON_TYPE = 'image/png';

/**
 * Keeps document title, html[lang], and the Sunflower favicon synchronized with
 * user language preferences and guards against SDL3/Emscripten overwriting them.
 */
export function installPageMetaSync(): () => void {
  if (typeof document === 'undefined' || !document.head) {
    return () => {};
  }

  let expectedTitle = prefs.lang === 'en' ? 'Plants vs. Zombies' : '植物大战僵尸';
  let syncing = false;
  let observer: MutationObserver | null = null;

  const syncMeta = (): void => {
    if (syncing) return;
    syncing = true;
    try {
      const expectedLang = prefs.lang === 'en' ? 'en' : 'zh-CN';
      if (document.documentElement.lang !== expectedLang) {
        document.documentElement.lang = expectedLang;
      }
      if (document.title !== expectedTitle) {
        document.title = expectedTitle;
      }

      const iconLinks = Array.from(
        document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')
      );
      let canonicalLink: HTMLLinkElement | null = null;

      for (const link of iconLinks) {
        const relTokens = link.rel.trim().toLowerCase().split(/\s+/);
        if (relTokens.includes('apple-touch-icon')) continue;
        if (!canonicalLink) {
          canonicalLink = link;
          if (link.rel !== 'icon') link.rel = 'icon';
          if (link.type !== ICON_TYPE) link.type = ICON_TYPE;
          if (link.getAttribute('href') !== ICON_HREF) {
            link.setAttribute('href', ICON_HREF);
          }
        } else {
          link.remove();
        }
      }

      if (!canonicalLink) {
        const link = document.createElement('link');
        link.rel = 'icon';
        link.type = ICON_TYPE;
        link.setAttribute('href', ICON_HREF);
        document.head.appendChild(link);
      }

      observer?.takeRecords();
    } finally {
      syncing = false;
    }
  };

  observer = new MutationObserver(() => {
    syncMeta();
  });

  observer.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['href', 'rel'],
  });

  const stopWatch = watch(
    () => prefs.lang,
    (lang) => {
      expectedTitle = lang === 'en' ? 'Plants vs. Zombies' : '植物大战僵尸';
      syncMeta();
    },
    { immediate: true }
  );

  return () => {
    stopWatch();
    observer?.disconnect();
    observer = null;
  };
}
