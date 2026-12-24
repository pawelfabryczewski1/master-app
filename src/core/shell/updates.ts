import { registerSW } from 'virtual:pwa-register';

/** New app versions wait for a tap, so an update never reloads the page in the middle of something. */
let apply: ((reload?: boolean) => Promise<void>) | null = null;
const listeners = new Set<() => void>();
let ready = false;

export function startUpdateChecks() {
  apply = registerSW({
    immediate: true,
    onNeedRefresh() { ready = true; listeners.forEach((l) => l()); },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // Look for a new version whenever the app comes back to the front, and hourly.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => undefined); });
      setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
}

export const updateReady = () => ready;
export const onUpdateReady = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const applyUpdate = () => apply?.(true);
