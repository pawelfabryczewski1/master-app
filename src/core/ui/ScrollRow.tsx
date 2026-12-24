import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

/**
 * A row of filters that scrolls sideways. Where there is more, the edge fades; with a mouse, which can't swipe,
 * an arrow shows as well. `className` places the row, `inner` sets its side padding.
 */
export function ScrollRow({ children, label, role = label ? 'group' : undefined, className = '-mx-4', inner = 'px-4' }: {
  children: ReactNode; label?: string; role?: string; className?: string; inner?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    const size = new ResizeObserver(look);
    size.observe(el);
    const chips = new MutationObserver(look);
    chips.observe(el, { childList: true, subtree: true, characterData: true });
    return () => { el.removeEventListener('scroll', look); size.disconnect(); chips.disconnect(); };
  }, []);
  const by = (dir: -1 | 1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.7, behavior: 'smooth' });
  const mask = more.left || more.right
    ? `linear-gradient(to right, ${more.left ? 'transparent, #000 2.5rem' : '#000'}, ${more.right ? '#000 calc(100% - 2.5rem), transparent' : '#000'})` : undefined;
  const arrow = 'absolute inset-y-0 hidden w-11 items-center justify-center text-2xl font-bold text-text pointer-fine:flex';
  return (
    <div className={`relative ${className}`}>
      <div ref={row} role={role} aria-label={label} style={{ maskImage: mask, WebkitMaskImage: mask }} className={`flex gap-2 overflow-x-auto py-1 [scrollbar-width:none] ${inner}`}>{children}</div>
      {/* The chips themselves are reachable by keyboard, so the arrows stay out of its way. */}
      {more.left && <button type="button" tabIndex={-1} onClick={() => by(-1)} aria-label={t.ui.scrollBack} className={`${arrow} left-0`}>‹</button>}
      {more.right && <button type="button" tabIndex={-1} onClick={() => by(1)} aria-label={t.ui.scrollOn} className={`${arrow} right-0`}>›</button>}
    </div>
  );
}
