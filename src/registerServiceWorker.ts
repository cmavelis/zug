import { registerSW } from 'virtual:pwa-register';

// With registerType 'autoUpdate', registerSW reloads the page as soon as an
// updated service worker activates (sw.ts calls skipWaiting + clientsClaim).
// Browsers only look for a new service worker on navigation, and an installed
// PWA resumed from the background (iOS especially) doesn't navigate, so also
// check whenever the app comes back to the foreground.
export const registerServiceWorker = () =>
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          registration.update().catch(() => {});
        }
      });
    },
  });
