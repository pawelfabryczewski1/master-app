// Self-service: My profile, Security (password, two-step verification, sessions), Preferences, Privacy.
import { ScrollRow } from '../ui/ScrollRow';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getClient, rpc } from '../access/client';
import { refreshMe, roleName, signOut, useAccess, type Preferences } from '../access/session';
import { isEmail } from '../access/permissions';
import { config } from '../config';
import { t } from '../i18n';
import { shareOrDownload } from '../ui/shareFile';
import { Avatar, Button, Field, Notice, PageHeader, StatusBadge, TextInput, fullName, when } from '../admin/ui';
import { LegalSheet, MfaEnroll, PasswordFields, confirmPassword, passwordOk } from '../auth/AuthGate';

type Tab = keyof typeof t.access.tabs;

export function AccountPage() {
  const me = useAccess((s) => s.me);
  const gate = useAccess((s) => s.gate);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('profile');
  if (gate !== 'ready' || !me) {
    return <div className="p-6"><h1 className="mb-2 text-2xl font-bold">{t.access.account}</h1><p>{t.access.guestBanner}</p><Button className="mt-3" onClick={() => navigate('/settings')}>{t.access.back}</Button></div>;
  }
  return (
    <div className="h-full overflow-y-auto pb-10">
      <PageHeader title={t.access.account} subtitle={t.access.accountHelp(me.profile.email)} />
      <ScrollRow role="tablist" label={t.access.account} className="pb-1">
        {(Object.keys(t.access.tabs) as Tab[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${tab === k ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{t.access.tabs[k]}</button>
        ))}
      </ScrollRow>
      <div className="mx-auto max-w-2xl px-4">
        {tab === 'profile' && <ProfileTab />}
        {tab === 'security' && <SecurityTab />}
        {tab === 'preferences' && <PreferencesTab />}
        {tab === 'privacy' && <PrivacyTab />}
      </div>
    </div>
  );
}

/** Shrinks a picture to 256 px WebP (or JPEG) as a data URL. */
async function resizeAvatar(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 256, 256);
  const webp = c.toDataURL('image/webp', 0.8);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', 0.8);
}

function ProfileTab() {
  const me = useAccess((s) => s.me)!;
  const p = me.profile;
  const [f, setF] = useState({ first: p.first_name, last: p.last_name, display: p.display_name });
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');

  async function save(patch: Record<string, unknown>) {
    const c = await getClient();
    const { error } = await c.from('profiles').update(patch).eq('id', p.id);
    setMsg(error ? { text: t.access.error, error: true } : { text: t.access.saved });
    if (!error) await refreshMe();
  }
  async function changeEmail() {
    if (!isEmail(email)) return setMsg({ text: t.access.badEmail, error: true });
    const bad = await confirmPassword(pw);
    if (bad) return setMsg({ text: bad, error: true });
    const c = await getClient();
    const { error } = await c.auth.updateUser({ email: email.trim() }, { emailRedirectTo: location.origin + import.meta.env.BASE_URL });
    setMsg(error ? { text: error.message, error: true } : { text: t.access.emailSent });
    if (!error) { setEmail(''); setPw(''); }
  }

  return (
    <div className="space-y-4 pt-2">
      <section className="flex items-center gap-4">
        <Avatar src={p.avatar} name={fullName(p)} size={72} />
        <div className="flex flex-wrap gap-2">
          <label className="flex min-h-12 cursor-pointer items-center rounded-xl bg-surface-2 px-4 font-semibold">
            {t.access.changePicture}
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const file = e.target.files?.[0]; e.target.value = '';
              if (file) await save({ avatar: await resizeAvatar(file) });
            }} />
          </label>
          {p.avatar && <Button kind="secondary" onClick={() => save({ avatar: null })}>{t.access.removePicture}</Button>}
        </div>
      </section>
      <section>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t.access.firstName}><TextInput value={f.first} maxLength={80} onChange={(e) => setF({ ...f, first: e.target.value })} /></Field>
          <Field label={t.access.lastName}><TextInput value={f.last} maxLength={80} onChange={(e) => setF({ ...f, last: e.target.value })} /></Field>
        </div>
        <Field label={t.access.displayName}><TextInput value={f.display} maxLength={80} onChange={(e) => setF({ ...f, display: e.target.value })} /></Field>
        <Button onClick={() => save({ first_name: f.first.trim(), last_name: f.last.trim(), display_name: f.display.trim() })}>{t.access.save}</Button>
      </section>
      <Notice msg={msg?.text} kind={msg?.error ? 'error' : 'info'} />
      <section className="rounded-2xl bg-surface p-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">{t.access.email}</dt><dd>{p.email}</dd>
          <dt className="text-muted">{t.access.role}</dt><dd>{roleName(me.role)}</dd>
          <dt className="text-muted">{t.access.status}</dt><dd><StatusBadge status={p.status} /></dd>
          <dt className="text-muted">{t.access.memberSince}</dt><dd>{when(p.created_at)}</dd>
        </dl>
      </section>
      <section>
        <h2 className="text-lg font-semibold">{t.access.changeEmail}</h2>
        <p className="text-sm text-muted">{t.access.changeEmailHelp}</p>
        <Field label={t.access.email}><TextInput type="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t.access.currentPassword}><TextInput type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Button kind="secondary" disabled={!email || !pw} onClick={changeEmail}>{t.access.changeEmail}</Button>
      </section>
    </div>
  );
}

interface SessionRow { id: string; created_at: string; last_seen_at: string; user_agent: string | null; current: boolean }

function deviceName(ua: string | null): string {
  if (!ua) return t.access.unknownDevice;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : t.access.device;
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : t.access.browser;
  return t.access.browserOn(br, os);
}

function SecurityTab() {
  const me = useAccess((s) => s.me)!;
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; status: string }[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  async function load() {
    const c = await getClient();
    const { data } = await c.auth.mfa.listFactors();
    setFactors((data?.totp ?? []).filter((f) => f.status === 'verified'));
    const { data: s } = await c.rpc('my_sessions');
    setSessions((s as SessionRow[]) ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function changePassword() {
    if (!passwordOk(pw, pw2)) return;
    const bad = await confirmPassword(cur);
    if (bad) return setMsg({ text: bad, error: true });
    const c = await getClient();
    const { error } = await c.auth.updateUser({ password: pw });
    setMsg(error ? { text: error.message, error: true } : { text: t.access.passwordChanged });
    if (!error) { setCur(''); setPw(''); setPw2(''); }
  }

  return (
    <div className="space-y-6 pt-2">
      <section>
        <h2 className="text-lg font-semibold">{t.access.changePassword}</h2>
        <input type="email" autoComplete="username" value={me.profile.email} readOnly hidden />
        <Field label={t.access.currentPassword}><TextInput type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <PasswordFields value={pw} onChange={setPw} repeat={pw2} onRepeat={setPw2} />
        <Button disabled={!cur || !passwordOk(pw, pw2)} onClick={changePassword}>{t.access.changePassword}</Button>
      </section>
      <Notice msg={msg?.text} kind={msg?.error ? 'error' : 'info'} />

      <section>
        <h2 className="text-lg font-semibold">{t.access.mfa}: {factors.length ? t.access.mfaOn : t.access.mfaOff}</h2>
        {me.mfa_required && <p className="text-sm text-muted">{t.access.mfaRequiredNote}</p>}
        {enrolling ? <MfaEnroll onDone={() => { setEnrolling(false); void load(); void refreshMe(); }} onCancel={() => setEnrolling(false)} />
          : factors.length === 0 ? <Button className="mt-2" onClick={() => setEnrolling(true)}>{t.access.mfaTurnOn}</Button>
          : !me.mfa_required && factors.map((f) => (
            <Button key={f.id} kind="secondary" className="mt-2" onClick={async () => {
              const c = await getClient();
              const { error } = await c.auth.mfa.unenroll({ factorId: f.id });
              setMsg(error ? { text: error.message, error: true } : undefined);
              void load();
            }}>{t.access.mfaTurnOff} ({f.friendly_name ?? 'TOTP'})</Button>
          ))}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{t.access.sessions}</h2>
        <ul>
          {sessions.map((s) => (
            <li key={s.id} className="flex min-h-14 items-center gap-3 border-b border-line">
              <span className="flex-1">
                <span className="block">{deviceName(s.user_agent)} {s.current && <span className="ml-1 rounded-full bg-done px-2 text-xs font-semibold text-on-done">{t.access.thisDevice}</span>}</span>
                <span className="block text-sm text-muted">{t.access.lastSeen(when(s.last_seen_at, true))}</span>
              </span>
              {!s.current && <button className="min-h-11 px-3 text-danger" onClick={async () => { await rpc('revoke_my_sessions', { p_session: s.id }); void load(); }}>{t.access.signOutDevice}</button>}
            </li>
          ))}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Button kind="secondary" onClick={async () => {
            const r = await rpc<{ ok: boolean; revoked?: number }>('revoke_my_sessions', { p_session: null });
            setMsg({ text: r.ok ? t.access.signedOutOthers(r.revoked ?? 0) : t.access.error, error: !r.ok });
            void load();
          }}>{t.access.signOutOthers}</Button>
          <Button kind="danger" onClick={() => void signOut()}>{t.access.signOut}</Button>
        </div>
      </section>
    </div>
  );
}

function PreferencesTab() {
  const me = useAccess((s) => s.me)!;
  const [prefs, setPrefs] = useState<Preferences>(me.preferences ?? { language: 'en', notifications: { product: false, security: true, reminders: true }, app: {} });
  const [msg, setMsg] = useState<string>();
  const navigate = useNavigate();
  async function save(next: Preferences) {
    setPrefs(next);
    const c = await getClient();
    const { error } = await c.from('user_preferences').upsert({ user_id: me.profile.id, language: next.language, notifications: next.notifications, updated_at: new Date().toISOString() });
    setMsg(error ? t.access.error : t.access.saved);
  }
  return (
    <div className="space-y-4 pt-2">
      <p className="text-sm text-muted">{t.access.appPrefs}</p>
      <Button kind="secondary" onClick={() => navigate('/settings')}>{t.nav.settings} ›</Button>
      <Field label={t.access.language}>
        <select value={prefs.language} onChange={(e) => save({ ...prefs, language: e.target.value as 'en' })} className="h-12 w-full rounded-xl border border-line bg-surface px-3">
          <option value="en">{t.access.languages.en}</option>
          <option value="pl" disabled>{t.access.languages.pl}</option>
        </select>
      </Field>
      <section>
        <h2 className="text-lg font-semibold">{t.access.notifications}</h2>
        {(Object.keys(t.access.notif) as (keyof typeof t.access.notif)[]).map((k) => (
          <label key={k} className="flex min-h-14 items-center justify-between gap-3 border-b border-line">
            <span>{t.access.notif[k]}</span>
            <input type="checkbox" checked={!!prefs.notifications[k]} onChange={(e) => save({ ...prefs, notifications: { ...prefs.notifications, [k]: e.target.checked } })} className="size-7 shrink-0 accent-[var(--color-accent)]" />
          </label>
        ))}
      </section>
      <Notice msg={msg} />
    </div>
  );
}

interface PrivacyRequest { id: string; kind: 'export' | 'delete'; status: string; created_at: string }

function PrivacyTab() {
  const me = useAccess((s) => s.me)!;
  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string>();
  const [legal, setLegal] = useState<'privacy' | 'terms'>();
  async function load() {
    const c = await getClient();
    const { data } = await c.from('privacy_requests').select('id, kind, status, created_at').eq('user_id', me.profile.id).order('created_at', { ascending: false });
    setRequests((data as PrivacyRequest[]) ?? []);
  }
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const openDelete = requests.find((r) => r.kind === 'delete' && r.status === 'open');
  return (
    <div className="space-y-5 pt-2">
      <section>
        <p className="leading-relaxed">{t.app.privacy}</p>
        <div className="mt-2 flex gap-4">
          <button className="text-accent underline" onClick={() => setLegal('privacy')}>{t.access.readPrivacy}</button>
          <button className="text-accent underline" onClick={() => setLegal('terms')}>{t.access.readTerms}</button>
        </div>
      </section>
      <section>
        <h2 className="text-lg font-semibold">{t.access.exportData}</h2>
        <p className="text-sm text-muted">{t.access.exportHelp}</p>
        <Button className="mt-2" onClick={async () => {
          const data = await rpc('export_my_data');
          if (data) await shareOrDownload(data, `${config().id}-my-data-${new Date().toISOString().slice(0, 10)}.json`);
        }}>{t.access.exportData}</Button>
      </section>
      <section>
        <h2 className="text-lg font-semibold">{t.access.deleteRequest}</h2>
        <p className="text-sm text-muted">{t.access.deleteHelp}</p>
        {openDelete ? (
          <>
            <Notice msg={t.access.deleteRequested} />
            <Button kind="secondary" className="mt-2" onClick={async () => { await rpc('cancel_privacy_request', { p_id: openDelete.id }); void load(); }}>{t.access.cancelRequest}</Button>
          </>
        ) : (
          <>
            <Field label={t.access.deleteNote}><TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
            <Button kind="danger" onClick={async () => {
              const r = await rpc('request_privacy', { p_kind: 'delete', p_note: note || null });
              setMsg(r.ok ? t.access.deleteRequested : t.access.error);
              void load();
            }}>{t.access.deleteRequest}</Button>
          </>
        )}
        <Notice msg={msg} />
      </section>
      {legal && <LegalSheet which={legal} onClose={() => setLegal(undefined)} />}
    </div>
  );
}
