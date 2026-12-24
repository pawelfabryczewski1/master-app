import { useLayoutEffect, useRef, useState } from 'react';

// Keyboard behaviour shared by everything that opens over the page: focus moves in, Tab stays inside,
// Escape closes the top one, and focus returns to what opened it.

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
interface Open { node: HTMLElement; close: () => void }
const stack: Open[] = [];
/** What opened the first of several dialogs in a row: a menu that opened a question is gone when the question closes. */
let opener: HTMLElement | undefined;

const usable = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';

function onKey(ev: KeyboardEvent) {
  const top = stack.at(-1);
  if (!top) return;
  if (ev.key === 'Escape') {
    ev.preventDefault();
    ev.stopPropagation();
    top.close();
    return;
  }
  if (ev.key !== 'Tab') return;
  const all = [...top.node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(usable);
  const at = document.activeElement as HTMLElement | null;
  const inside = !!at && top.node.contains(at);
  const first = all[0] ?? top.node;
  const last = all.at(-1) ?? top.node;
  if (!inside || at === top.node || (ev.shiftKey ? at === first : at === last)) {
    ev.preventDefault();
    (ev.shiftKey ? last : first).focus();
  }
}

/** Put the ref on the element with role="dialog" (tabIndex -1). An element marked data-autofocus gets the focus, else the dialog itself. */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  // Read while rendering: afterwards an input with autoFocus has already taken the focus.
  const [before] = useState(() => document.activeElement as HTMLElement | null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const me: Open = { node, close: () => close.current() };
    if (!stack.length) window.addEventListener('keydown', onKey, true);
    stack.push(me);
    if (!node.contains(document.activeElement)) (node.querySelector<HTMLElement>('[data-autofocus]') ?? node).focus({ preventScroll: true });
    return () => {
      stack.splice(stack.indexOf(me), 1);
      if (!stack.length) window.removeEventListener('keydown', onKey, true);
      const at = document.activeElement;
      // Focus already went somewhere on purpose.
      if (at && at !== document.body && !node.contains(at)) return;
      const back = before?.isConnected && before !== document.body ? before : opener;
      if (back?.isConnected) { opener = back; back.focus({ preventScroll: true }); }
    };
  }, [before]);
  return ref;
}
