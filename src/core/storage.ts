// The only place that touches localStorage and sessionStorage (checked by tests/isolation.test.ts).
// Several apps can live on one address and then share this storage, so every name gets the app's id.
import { scoped } from './config.ts';

const box = (pick: () => Storage) => ({
  get(name: string): string | null {
    try { return pick().getItem(scoped(name)); } catch { return null; }
  },
  /** False when it could not be kept: a private window, or no room. */
  set(name: string, value: string): boolean {
    try { pick().setItem(scoped(name), value); return true; } catch { return false; }
  },
  remove(name: string): void {
    try { pick().removeItem(scoped(name)); } catch { /* nothing to remove */ }
  },
  json<T>(name: string): T | null {
    try { const v = pick().getItem(scoped(name)); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
});

/** Kept until the app is removed. */
export const local = box(() => localStorage);
/** Kept until the window closes. */
export const session = box(() => sessionStorage);
