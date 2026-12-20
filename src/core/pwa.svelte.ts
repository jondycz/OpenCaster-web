// Installing and updating the app.
interface InstallPrompt extends Event { prompt(): Promise<{ outcome: string }> }

class Pwa {
  installable = $state.raw<InstallPrompt | null>(null);
  update = $state.raw<ServiceWorker | null>(null);

  start() {
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installable = e as InstallPrompt; });
    addEventListener('appinstalled', () => { this.installable = null; });
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && this.update) location.reload(); });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const waiting = () => { if (reg.waiting && navigator.serviceWorker.controller) this.update = reg.waiting; };
      waiting();
      reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', waiting));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch((e) => console.warn('offline support unavailable', e));
  }
  async install() { const p = this.installable; this.installable = null; await p?.prompt(); }
  applyUpdate() { this.update?.postMessage('update'); }
}
export const pwa = new Pwa();
