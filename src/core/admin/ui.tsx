// Small building blocks shared by the sign-in, account and administration screens.
import { AlertBox } from '../ui/Sheet';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AccountStatus } from '../access/permissions';
import { locale, t } from '../i18n';

export function PageHeader({ title, subtitle, back = true, right }: { title: string; subtitle?: string; back?: boolean | string; right?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="pt-safe sticky top-0 z-10 bg-bg/95 px-2 pb-2 backdrop-blur">
      {back && <button onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))} className="min-h-12 px-3 text-lg text-accent">‹ {t.access.back}</button>}
      <div className="flex items-end gap-3 px-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {right}
      </div>
    </header>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block py-2">
      <span className="mb-1 block text-sm font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`h-12 w-full rounded-xl border border-line bg-surface px-3 text-[17px] placeholder:text-muted disabled:opacity-60 ${props.className ?? ''}`} />;
}

export function Select({ value, onChange, options, label, disabled }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string; disabled?: boolean }) {
  return (
    <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
      className="h-12 w-full rounded-xl border border-line bg-surface px-3 text-[17px] disabled:opacity-60">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export function Button({ children, onClick, kind = 'primary', disabled, type = 'button', className = '' }: {
  children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'; className?: string;
}) {
  const k = kind === 'primary' ? 'bg-accent text-on-accent' : kind === 'danger' ? 'bg-danger text-on-danger' : 'bg-surface-2';
  return <button type={type} onClick={onClick} disabled={disabled} className={`min-h-12 rounded-xl px-4 font-semibold disabled:opacity-50 ${k} ${className}`}>{children}</button>;
}

const STATUS_STYLE: Record<AccountStatus, string> = {
  active: 'bg-done text-on-done',
  pending: 'bg-surface-2 text-text',
  suspended: 'bg-danger text-on-danger',
  inactive: 'bg-surface-2 text-muted line-through',
};
export function StatusBadge({ status, reason }: { status: AccountStatus; reason?: string | null }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}
      title={reason ? t.access.pendingReasons[reason] : undefined}>
      {t.access.statuses[status]}{status === 'pending' && reason ? ` · ${t.access.pendingReasons[reason]}` : ''}
    </span>
  );
}

export function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?';
  return src
    ? <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="flex shrink-0 items-center justify-center rounded-full bg-surface-2 font-semibold text-muted" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>;
}

export const fullName = (p: { first_name: string; last_name: string; display_name: string; email: string }) =>
  p.display_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email;

export function when(iso: string | null | undefined, withTime = false): string {
  if (!iso) return t.access.never;
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Notice({ msg, kind = 'info' }: { msg?: string | null; kind?: 'info' | 'error' }) {
  if (!msg) return null;
  return <p role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl px-3 py-2 text-sm ${kind === 'error' ? 'bg-danger/10 text-danger' : 'bg-surface-2'}`}>{msg}</p>;
}

/**
 * Confirmation for sensitive actions. Optional reason / date fields, and for destructive actions
 * a word the admin must type (e.g. the email address) before the button works.
 */
export function ConfirmAction({ title, body, confirmLabel, danger, reason, until, typeToConfirm, onConfirm, onCancel }: {
  title: string; body: string; confirmLabel: string; danger?: boolean; reason?: boolean; until?: boolean; typeToConfirm?: string;
  onConfirm: (v: { reason?: string; until?: string | null }) => void | Promise<void>; onCancel: () => void;
}) {
  const [why, setWhy] = useState('');
  const [date, setDate] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();
  return (
    <AlertBox title={title} body={body} onCancel={onCancel} wide>
        {reason && <Field label={t.access.reason}><TextInput value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} /></Field>}
        {until && <Field label={t.access.until}><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
        {typeToConfirm && <Field label={typeToConfirm}><TextInput value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoCorrect="off" /></Field>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button onClick={onCancel} className="min-h-14 rounded-2xl bg-surface-2 font-semibold">{t.access.cancel}</button>
          <button disabled={!ok || busy} onClick={async () => {
            setBusy(true);
            try { await onConfirm({ reason: why || undefined, until: date ? new Date(`${date}T23:59:59`).toISOString() : null }); } finally { setBusy(false); }
          }} className={`min-h-14 rounded-2xl font-semibold disabled:opacity-50 ${danger ? 'bg-danger text-on-danger' : 'bg-accent text-on-accent'}`}>{confirmLabel}</button>
        </div>
    </AlertBox>
  );
}

export function NotAllowed() {
  const navigate = useNavigate();
  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold">{t.access.notAllowed}</h1>
      <button onClick={() => navigate('/')} className="mt-3 min-h-12 text-accent">{t.access.goHome}</button>
    </div>
  );
}
