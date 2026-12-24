import { useEffect } from 'react';
import { useToast } from './toastStore';

/** Mounted once in App. Messages clear themselves; one with a button stays longer. */
export function ToastHost() {
  const { text, tone, action, id, hide } = useToast();
  const wait = action ? 8000 : tone === 'error' ? 6000 : 4000;
  useEffect(() => { if (!text) return; const timer = window.setTimeout(hide, wait); return () => window.clearTimeout(timer); }, [text, id, wait, hide]);
  const error = tone === 'error';
  return (
    <div role="status" aria-live={error ? 'assertive' : 'polite'} className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+var(--safe-b))] z-[65] mx-auto max-w-md md:bottom-6">
      {text && (
        <div key={id} className="slide-in pointer-events-auto flex min-h-14 items-center gap-1 rounded-2xl border border-line bg-surface-2 py-1 pr-1 pl-4 shadow-2xl">
          <p className={`min-w-0 flex-1 py-2 font-semibold break-words ${error ? 'text-danger' : ''}`}><span aria-hidden className={error ? '' : 'text-done'}>{error ? '! ' : '✓ '}</span>{text}</p>
          {action && <button onClick={() => { hide(); void action.run(); }} className="min-h-12 shrink-0 rounded-xl px-4 font-bold text-accent">{action.label}</button>}
        </div>
      )}
    </div>
  );
}
