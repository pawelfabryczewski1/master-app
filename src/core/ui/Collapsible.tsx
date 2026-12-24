import { useState, type ReactNode } from 'react';
import { local } from '../storage';

/** A settings section that folds away. Remembers open/closed per section on this phone. */
export function Collapsible({ id, title, summary, defaultOpen = false, children }: { id: string; title: string; summary?: string; defaultOpen?: boolean; children: ReactNode }) {
  const key = `section-open:${id}`;
  const [open, setOpen] = useState(() => { const v = local.get(key); return v === null ? defaultOpen : v === '1'; });
  const toggle = () => { setOpen(!open); local.set(key, open ? '0' : '1'); };
  return (
    <section className="border-b border-line">
      <button onClick={toggle} aria-expanded={open} className="flex min-h-16 w-full items-center gap-3 px-4 text-left">
        <span className="flex-1">
          <span className="block text-lg font-semibold">{title}</span>
          {summary && !open && <span className="block text-sm text-muted">{summary}</span>}
        </span>
        <span className={`text-xl text-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden>›</span>
      </button>
      {open && <div className="pb-5">{children}</div>}
    </section>
  );
}
