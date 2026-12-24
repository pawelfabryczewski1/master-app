import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigationType } from 'react-router-dom';

const STEP = 40;
/** Where each list was when it was left, so Back returns to the same row. Kept until the app closes. */
const places = new Map<string, { top: number; count: number; resetKey: string }>();

/**
 * Draws a long list a screenful at a time as you scroll, instead of every row at once.
 * Put `scrollRef` on the scrolling element and `endRef` on an element after the last row.
 * A new `resetKey` (search or filters) starts again from the top; `place` names a list to come back to.
 * `listTop`: where the list begins on a page with more above it; a new key then goes up no further than that.
 */
export function useProgressiveList<T>(items: T[], resetKey: string, place?: string, listTop?: () => number) {
  const isBack = useNavigationType() === 'POP';
  const [saved] = useState(() => {
    const p = place && isBack ? places.get(place) : undefined;
    return p?.resetKey === resetKey ? p : undefined;
  });
  const [state, setState] = useState({ key: resetKey, count: saved?.count ?? STEP });
  const count = state.key === resetKey ? state.count : STEP;
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const latest = useRef({ count, resetKey });
  latest.current = { count, resetKey };

  const top = useRef(listTop);
  top.current = listTop;

  // Back: same place. New search or filter: top.
  const restored = useRef(false);
  const lastKey = useRef(resetKey);
  useLayoutEffect(() => {
    if (!scroller) return;
    if (!restored.current) { restored.current = true; if (saved) scroller.scrollTop = saved.top; }
    if (lastKey.current !== resetKey) { lastKey.current = resetKey; scroller.scrollTop = Math.min(scroller.scrollTop, top.current?.() ?? 0); }
  }, [scroller, saved, resetKey]);

  useEffect(() => {
    if (!scroller || !place) return;
    const remember = () => places.set(place, { top: scroller.scrollTop, ...latest.current });
    scroller.addEventListener('scroll', remember, { passive: true });
    return () => scroller.removeEventListener('scroll', remember);
  }, [scroller, place]);

  const more = count < items.length;
  useEffect(() => {
    if (!scroller || !end || !more) return;
    // Two screens ahead, so rows are there before you reach them.
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setState({ key: resetKey, count: count + STEP });
    }, { root: scroller, rootMargin: '1600px 0px' });
    io.observe(end);
    return () => io.disconnect();
  }, [scroller, end, more, count, resetKey]);

  return { shown: more ? items.slice(0, count) : items, scrollRef: useCallback((el: HTMLElement | null) => setScroller(el), []), endRef: useCallback((el: HTMLElement | null) => setEnd(el), []) };
}
