import { liveQuery } from 'dexie';
import { create } from 'zustand';
import { coreDb, type Settings } from './db';

export const SETTINGS_DEFAULTS: Settings = {
  id: 'settings', updatedAt: 0, sound: true, voice: true, vibration: true, countdownBeeps: 3, cueAudioMode: 'mix', todayLook: 'standard',
};

const store = create<Settings>(() => SETTINGS_DEFAULTS);
export const useSettings = store;
/** For code outside a component. */
export const settings = () => store.getState();
export const onSettings = (listener: (s: Settings) => void) => store.subscribe(listener);

/** Changes at once on screen, then in the database. */
export async function updateSettings(change: Partial<Omit<Settings, 'id' | 'updatedAt'>>): Promise<void> {
  const next = { ...store.getState(), ...change, updatedAt: Date.now() };
  store.setState(next, true);
  await coreDb().settings.put(next);
}

/** Follows the database, also when another window changes it. Resolves with the first answer, or after a second without one. */
export function startSettings(): Promise<void> {
  return new Promise((done) => {
    const timer = setTimeout(done, 1000);
    const first = () => { clearTimeout(timer); done(); };
    liveQuery(() => coreDb().settings.get('settings')).subscribe({
      next: (row) => { store.setState({ ...SETTINGS_DEFAULTS, ...row }, true); first(); },
      // No database (a private window): the app works, settings last until it closes.
      error: first,
    });
  });
}
