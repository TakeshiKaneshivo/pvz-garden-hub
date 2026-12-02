/**
 * Unregister any legacy Service Workers (e.g. ./sw.js from upstream pvz-browser)
 * so cached HTML shells never shadow dynamic Lobby/Player/API routes.
 */
export async function unregisterLegacyServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations.map((reg) => reg.unregister().catch(() => false))
    );
  } catch {
    // Ignore restricted/private-mode environments
  }
}
