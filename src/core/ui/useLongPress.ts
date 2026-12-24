import { useRef, type MouseEvent, type TouchEvent } from 'react';

/**
 * Long-press (550 ms without moving) on touch, right-click on a computer.
 * The click that ends a long-press is swallowed so the link under the finger doesn't open.
 */
export function useLongPress(onLongPress: () => void, ms = 550) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => { if (timer.current !== null) window.clearTimeout(timer.current); timer.current = null; };
  return {
    onTouchStart: (e: TouchEvent) => {
      fired.current = false;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      clear();
      timer.current = window.setTimeout(() => { fired.current = true; navigator.vibrate?.(15); onLongPress(); }, ms);
    },
    onTouchMove: (e: TouchEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.touches[0].clientX - s.x, e.touches[0].clientY - s.y) > 10) clear();
    },
    onTouchEnd: clear,
    onTouchCancel: clear,
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); if (!fired.current) onLongPress(); },
    onClick: (e: MouseEvent) => { if (fired.current) { e.preventDefault(); fired.current = false; } },
  };
}
