import type { PvzModule } from './assets-loader';

export function handleSeedShortcut(event: KeyboardEvent, module: PvzModule | null): void {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.target !== document.activeElement ||
    module?.wasmSoftKeyboardState?.active ||
    !/^[0-9]$/.test(event.key)
  ) {
    return;
  }

  const slot = event.key === '0' ? 9 : Number(event.key) - 1;
  if (module?._pvzSelectSeedSlot?.(slot) === 1) {
    event.preventDefault();
  }
}
