import { useId, type ReactNode } from 'react';
import { t } from '../i18n';
import { useDialog } from './useDialog';

/** Bottom sheet used for menus and pickers; a centred window on large screens. Tap the backdrop, ✕ or Escape to close. The footer stays in view while the rest scrolls. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div ref={ref} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col justify-end bg-scrim/60 desk:justify-center desk:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="pb-safe mx-auto flex max-h-[calc(var(--page-h)*.85)] w-full max-w-2xl flex-col rounded-t-3xl bg-surface desk:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 pt-3 pr-2 pl-4">
          <div aria-hidden className="mx-auto mb-1 h-1.5 w-12 rounded-full bg-line desk:hidden" />
          <div className="mb-1 flex items-start gap-2">
            <h2 className="min-w-0 flex-1 py-2.5 text-lg leading-snug font-semibold break-words">{title}</h2>
            <button type="button" onClick={onClose} aria-label={t.ui.close} className="flex size-12 shrink-0 items-center justify-center rounded-full text-xl text-muted">✕</button>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 pt-1">{children}</div>
        {footer && <div className="border-t border-line px-4 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function SheetButton({ onClick, children, danger }: { onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`mb-2 flex min-h-14 w-full items-center rounded-2xl bg-surface-2 px-4 py-2 text-left text-[17px] font-medium ${danger ? 'text-danger' : ''}`}>
      {children}
    </button>
  );
}

/** The window of a question. `onCancel` is also what Escape does. */
export function AlertBox({ title, body, onCancel, wide, children }: { title: string; body?: string; onCancel: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useDialog(onCancel);
  const bodyId = useId();
  return (
    <div ref={ref} tabIndex={-1} className="fixed inset-0 z-[60] flex items-center justify-center bg-scrim/70 px-6" role="alertdialog" aria-modal="true" aria-label={title} aria-describedby={body ? bodyId : undefined}>
      <div className={`max-h-[calc(var(--page-h)*.92)] w-full overflow-y-auto rounded-3xl bg-surface p-5 ${wide ? 'max-w-md' : 'max-w-sm'}`}>
        <h2 className="text-xl font-bold break-words">{title}</h2>
        {body && <p id={bodyId} className="mt-2 text-muted">{body}</p>}
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, body, confirmLabel, onConfirm, onCancel }: {
  title: string; body?: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <AlertBox title={title} body={body} onCancel={onCancel}>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button data-autofocus onClick={onCancel} className="min-h-14 rounded-2xl bg-surface-2 font-semibold">{t.ui.cancel}</button>
        <button onClick={onConfirm} className="min-h-14 rounded-2xl bg-danger font-semibold text-on-danger">{confirmLabel}</button>
      </div>
    </AlertBox>
  );
}
