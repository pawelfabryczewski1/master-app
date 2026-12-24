import { create } from 'zustand';

export interface ToastOptions {
  /** 'error': something didn't work; read out at once. */
  tone?: 'done' | 'error';
  /** One thing to do about it, such as Undo. */
  action?: { label: string; run: () => unknown };
}
interface ToastState extends ToastOptions { text: string | null; /** New for every message, so the same words twice count as two. */ id: number; show: (text: string, o?: ToastOptions) => void; hide: () => void }

/** One short message at a time, shown over any screen (ToastHost). */
export const useToast = create<ToastState>()((set) => ({
  text: null,
  id: 0,
  show: (text, o) => set((s) => ({ text, tone: o?.tone, action: o?.action, id: s.id + 1 })),
  hide: () => set({ text: null, action: undefined }),
}));
/** For code outside a component's render. */
export const toast = (text: string, o?: ToastOptions) => useToast.getState().show(text, o);
