/* PWA helpers: register the service worker and surface install state. */
const byId = (id) => document.getElementById(id);

let deferredPrompt = null;

export function initPwa({ t, toast }) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Offline support is a progressive enhancement; never block the app.
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    const button = byId('pwaInstall');
    if (button) button.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    const button = byId('pwaInstall');
    if (button) button.hidden = true;
    toast(t('pwa.installed'));
  });

  const button = byId('pwaInstall');
  if (button) {
    button.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      deferredPrompt = null;
      button.hidden = true;
      if (choice?.outcome === 'accepted') toast(t('pwa.installed'));
    });
  }

  const status = byId('pwaStatus');
  if (status) {
    status.textContent = navigator.onLine
      ? t('pwa.online')
      : t('pwa.offline');
  }
  window.addEventListener('online', () => {
    if (status) status.textContent = t('pwa.online');
  });
  window.addEventListener('offline', () => {
    if (status) status.textContent = t('pwa.offline');
  });
}
