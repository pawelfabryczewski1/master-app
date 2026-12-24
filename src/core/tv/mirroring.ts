import { create } from 'zustand';
import { session } from '../storage';

const KEY = 'mirroring-helper';

/**
 * A web app can't start, stop or even see Screen Mirroring: iPhone keeps that to itself. So this is
 * only what the person says ("I'm mirroring"), never shown as a connection. While it is on, the screen
 * stays awake and personal details are covered. It ends with the app, so it can't be forgotten for days.
 */
export const useMirroring = create<{ on: boolean; set: (on: boolean) => void }>()((set) => ({
  on: session.get(KEY) === '1',
  set: (on) => {
    if (on) session.set(KEY, '1'); else session.remove(KEY);
    set({ on });
  },
}));
