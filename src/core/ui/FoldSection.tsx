import { useId, useState, type ReactNode } from 'react';
import { local } from '../storage';

/**
 * A titled section of a home screen. With `foldId` the title folds it away (remembered on this phone),
 * and the summary keeps the key fact in view while it is closed.
 */
export function FoldSection({ title, foldId, summary, action, accent, className = '', children }: {
  title: string; foldId?: string; summary?: string; action?: ReactNode; accent?: boolean; className?: string; children: ReactNode;
}) {
  const key = `section-open:${foldId}`;
  const bodyId = useId();
  const [open, setOpen] = useState(() => !foldId || local.get(key) !== '0');
  const toggle = () => { setOpen(!open); local.set(key, open ? '0' : '1'); };
  const heading = `text-sm font-bold uppercase tracking-wide ${accent ? 'text-accent' : 'text-muted'}`;
  return (
    <section className={className}>
      <div className="flex min-h-11 items-center gap-2">
        {foldId ? (
          <h2 className="min-w-0 flex-1">
            <button onClick={toggle} aria-expanded={open} aria-controls={bodyId} className="flex min-h-11 w-full min-w-0 items-center gap-2 text-left">
              <span aria-hidden className={`w-3 shrink-0 text-center text-lg text-muted transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
              <span className={`shrink-0 ${heading}`}>{title}</span>
              {!open && summary && <span className="min-w-0 truncate text-sm text-muted">{summary}</span>}
            </button>
          </h2>
        ) : <h2 className={`min-w-0 flex-1 ${heading}`}>{title}</h2>}
        {open && action}
      </div>
      <div id={bodyId} hidden={!open}>{open && children}</div>
    </section>
  );
}
