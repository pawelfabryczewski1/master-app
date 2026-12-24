// Administration → one user: personal, access information, and account actions.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getClient, rpc } from '../access/client';
import { canAssignRole } from '../access/permissions';
import { roleName, useAccess, useCan, usePermissions } from '../access/session';
import type { Profile } from '../access/session';
import { t } from '../i18n';
import { AdminLayout } from './AdminLayout';
import { adminActions, useRoles } from './adminApi';
import { Avatar, Button, ConfirmAction, Field, Notice, Select, StatusBadge, TextInput, fullName, when } from './ui';


interface Detail {
  ok: boolean; error?: string;
  profile: Profile & { approved_at: string | null; status_changed_at: string | null; invited_at: string | null };
  role: { id: string; name: string; rank: number };
  mfa_enabled: boolean; sessions: number;
  invitation: { id: string; status: string; send_count: number; last_sent_at: string; expires_at: string } | null;
  privacy_requests: { id: string; kind: string; status: string; note: string | null; created_at: string }[];
  manage_error: string | null;
}
type Action = 'approve' | 'reactivate' | 'suspend' | 'deactivate' | 'revoke' | 'reset' | 'resend' | 'revokeInvite' | 'delete' | { role: string };

export function UserDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [d, setD] = useState<Detail>();
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [confirm, setConfirm] = useState<Action>();
  const [editing, setEditing] = useState(false);
  const [audit, setAudit] = useState<{ id: number; at: string; action: string; result: string; actor_label: string | null }[]>([]);
  const { roles } = useRoles();
  const perms = usePermissions();
  const me = useAccess((s) => s.me);
  const can = { edit: useCan('users.edit'), suspend: useCan('users.suspend'), role: useCan('users.change_role'), del: useCan('users.delete'), create: useCan('users.create'), audit: useCan('system.audit') };

  const load = useCallback(async () => {
    setD(await rpc<Detail>('admin_get_user', { p_id: id }));
    if (perms.has('system.audit')) {
      const c = await getClient();
      const { data } = await c.from('audit_logs').select('id, at, action, result, actor_label').or(`target_id.eq.${id},actor_id.eq.${id}`).order('at', { ascending: false }).limit(15);
      setAudit((data as typeof audit) ?? []);
    }
  }, [id, perms]);
  useEffect(() => { void load(); }, [load]);

  if (!d) return <AdminLayout need={['users.view']} title={t.access.sections.users}><p role="status" className="text-muted">{t.access.loading}</p></AdminLayout>;
  if (!d.ok) return <AdminLayout need={['users.view']} title={t.access.sections.users}><Notice kind="error" msg={d.error} /></AdminLayout>;
  const p = d.profile;
  const manageable = !d.manage_error;
  const myRole = roles.find((r) => r.id === me?.role.id);
  const assignable = myRole ? roles.filter((r) => canAssignRole(myRole, perms, r, r.permissions)) : [];

  async function run(a: Action, v: { reason?: string; until?: string | null }) {
    const r = typeof a === 'object' ? await adminActions.changeRole(id, a.role)
      : a === 'approve' || a === 'reactivate' ? await adminActions.setStatus(id, 'active', v.reason)
      : a === 'suspend' ? await adminActions.setStatus(id, 'suspended', v.reason, v.until)
      : a === 'deactivate' ? await adminActions.setStatus(id, 'inactive', v.reason)
      : a === 'revoke' ? await adminActions.revokeSessions(id)
      : a === 'reset' ? await adminActions.resetPassword(id)
      : a === 'resend' ? await adminActions.resend(d!.invitation!.id)
      : a === 'revokeInvite' ? await adminActions.revokeInvite(d!.invitation!.id)
      : await adminActions.remove(id);
    setConfirm(undefined);
    if (!r.ok) return setMsg({ text: r.error ?? t.access.error, error: true });
    if (a === 'delete' || (a === 'revokeInvite')) return navigate('/admin/users', { replace: true });
    setMsg({ text: r.warning ?? t.access.saved });
    void load();
  }

  const body = (a: Action) => typeof a === 'object' ? t.access.confirm.role(p.email, roles.find((r) => r.id === a.role)?.name ?? a.role)
    : a === 'approve' ? t.access.confirm.approve(p.email) : a === 'reactivate' ? t.access.confirm.reactivate(p.email)
    : a === 'suspend' ? t.access.confirm.suspend(p.email) : a === 'deactivate' ? t.access.confirm.deactivate(p.email)
    : a === 'revoke' ? t.access.confirm.revoke(p.email) : a === 'reset' ? t.access.confirm.reset(p.email)
    : a === 'resend' ? t.access.invited(p.email) : a === 'revokeInvite' ? t.access.confirm.revokeInvite(p.email) : t.access.confirm.delete(p.email);
  const label = (a: Action) => (typeof a === 'object' ? t.access.act.changeRole : t.access.act[a]);

  const inviteOpen = d.invitation && ['pending', 'expired', 'failed'].includes(d.invitation.status) && p.status === 'pending' && p.pending_reason === 'invitation';
  return (
    <AdminLayout need={['users.view']} title={fullName(p)} subtitle={p.email}>
      <div className="flex items-center gap-4">
        <Avatar src={p.avatar} name={fullName(p)} size={72} />
        <div className="space-y-1">
          <StatusBadge status={p.status} reason={p.pending_reason} />
          <p className="text-sm text-muted">{roleName(d.role)}</p>
          {p.status_reason && <p className="text-sm">{p.status_reason}{p.suspended_until ? ` · ${t.access.until.split(' ')[0]} ${when(p.suspended_until)}` : ''}</p>}
        </div>
      </div>
      {!manageable && <div className="mt-3"><Notice msg={`${t.access.cantManage} ${d.manage_error ?? ''}`} /></div>}
      <div className="mt-3"><Notice msg={msg?.text} kind={msg?.error ? 'error' : 'info'} /></div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl bg-surface p-4">
          <h2 className="mb-2 font-semibold">{t.access.personal}</h2>
          {editing ? <EditNames p={p} onDone={(m) => { setEditing(false); if (m) { setMsg(m); void load(); } }} /> : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">{t.access.firstName}</dt><dd>{p.first_name || '–'}</dd>
              <dt className="text-muted">{t.access.lastName}</dt><dd>{p.last_name || '–'}</dd>
              <dt className="text-muted">{t.access.displayName}</dt><dd>{p.display_name || '–'}</dd>
              <dt className="text-muted">{t.access.email}</dt><dd className="break-all">{p.email}</dd>
              <dt className="text-muted">{t.access.registered}</dt><dd>{when(p.created_at)}</dd>
            </dl>
          )}
          {can.edit && manageable && !editing && <Button kind="secondary" className="mt-3" onClick={() => setEditing(true)}>{t.access.act.edit}</Button>}
        </section>

        <section className="rounded-2xl bg-surface p-4">
          <h2 className="mb-2 font-semibold">{t.access.access}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted">{t.access.role}</dt><dd>{roleName(d.role)}</dd>
            <dt className="text-muted">{t.access.status}</dt><dd>{t.access.statuses[p.status]}</dd>
            <dt className="text-muted">{t.access.lastLogin}</dt><dd>{when(p.last_login_at, true)}</dd>
            <dt className="text-muted">{t.access.lastActivity}</dt><dd>{when(p.last_activity_at, true)}</dd>
            <dt className="text-muted">{t.access.invitation}</dt><dd>{d.invitation ? `${t.access.invitationStatus[d.invitation.status]} · ${t.access.sent(d.invitation.send_count, when(d.invitation.last_sent_at))}` : '–'}</dd>
            <dt className="text-muted">{t.access.email}</dt><dd>{p.email_verified ? t.access.verified : t.access.notVerified}</dd>
            <dt className="text-muted">{t.access.mfaEnabled}</dt><dd>{d.mfa_enabled ? t.access.mfaOn : t.access.mfaOff}</dd>
            <dt className="text-muted">{t.access.openSessions}</dt><dd>{d.sessions}</dd>
          </dl>
          {can.role && manageable && (
            <div className="mt-3">
              <Select label={t.access.act.changeRole} value={p.role_id} disabled={!assignable.length}
                onChange={(role) => role !== p.role_id && setConfirm({ role })}
                options={(assignable.some((r) => r.id === p.role_id) ? assignable : [{ id: p.role_id, name: roleName(d.role) }, ...assignable]).map((r) => [r.id, r.name] as [string, string])} />
            </div>
          )}
        </section>
      </div>

      {manageable && (
        <section className="mt-4">
          <h2 className="mb-2 font-semibold">{t.access.actions}</h2>
          <div className="flex flex-wrap gap-2">
            {can.suspend && p.status === 'pending' && p.pending_reason === 'approval' && <Button onClick={() => setConfirm('approve')}>{t.access.act.approve}</Button>}
            {can.suspend && (p.status === 'suspended' || p.status === 'inactive') && <Button onClick={() => setConfirm('reactivate')}>{t.access.act.reactivate}</Button>}
            {can.suspend && p.status === 'active' && <Button kind="secondary" onClick={() => setConfirm('suspend')}>{t.access.act.suspend}</Button>}
            {can.suspend && p.status !== 'inactive' && p.status !== 'pending' && <Button kind="secondary" onClick={() => setConfirm('deactivate')}>{t.access.act.deactivate}</Button>}
            {can.edit && d.sessions > 0 && <Button kind="secondary" onClick={() => setConfirm('revoke')}>{t.access.act.revoke}</Button>}
            {can.edit && p.status === 'active' && <Button kind="secondary" onClick={() => setConfirm('reset')}>{t.access.act.reset}</Button>}
            {can.create && inviteOpen && <Button kind="secondary" onClick={() => setConfirm('resend')}>{t.access.act.resend}</Button>}
            {can.create && inviteOpen && <Button kind="secondary" onClick={() => setConfirm('revokeInvite')}>{t.access.act.revokeInvite}</Button>}
            {can.del && <Button kind="danger" onClick={() => setConfirm('delete')}>{t.access.act.delete}</Button>}
          </div>
        </section>
      )}

      {d.privacy_requests.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 font-semibold">{t.access.privacyRequests}</h2>
          <ul>{d.privacy_requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 text-sm">
              <span className="flex-1">{r.kind === 'delete' ? t.access.deleteRequest : t.access.exportData} · {when(r.created_at)} · {r.status}{r.note ? ` · “${r.note}”` : ''}</span>
              {r.status === 'open' && can.edit && <>
                <Button kind="secondary" onClick={async () => { await adminActions.resolvePrivacy(r.id, 'done'); void load(); }}>{t.access.markDone}</Button>
                <Button kind="secondary" onClick={async () => { await adminActions.resolvePrivacy(r.id, 'rejected'); void load(); }}>{t.access.reject}</Button>
              </>}
            </li>
          ))}</ul>
        </section>
      )}

      {can.audit && audit.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 font-semibold">{t.access.recentAudit}</h2>
          <ul className="text-sm">{audit.map((a) => (
            <li key={a.id} className="flex gap-3 border-b border-line py-2">
              <span className="w-40 shrink-0 text-muted">{when(a.at, true)}</span>
              <span className="flex-1">{a.action}{a.actor_label ? ` · ${a.actor_label}` : ''}</span>
              <span className={a.result === 'success' ? 'text-muted' : 'text-danger'}>{t.access.results[a.result]}</span>
            </li>
          ))}</ul>
        </section>
      )}

      {confirm && (
        <ConfirmAction title={label(confirm)} body={body(confirm)} confirmLabel={label(confirm)}
          danger={confirm === 'delete' || confirm === 'suspend' || confirm === 'deactivate'}
          reason={confirm === 'suspend' || confirm === 'deactivate' || confirm === 'reactivate' || confirm === 'approve'}
          until={confirm === 'suspend'} typeToConfirm={confirm === 'delete' ? p.email : undefined}
          onCancel={() => setConfirm(undefined)} onConfirm={(v) => run(confirm, v)} />
      )}
    </AdminLayout>
  );
}

function EditNames({ p, onDone }: { p: Profile; onDone: (m?: { text: string; error?: boolean }) => void }) {
  const [f, setF] = useState({ first: p.first_name, last: p.last_name, display: p.display_name });
  return (
    <div>
      <Field label={t.access.firstName}><TextInput value={f.first} maxLength={80} onChange={(e) => setF({ ...f, first: e.target.value })} /></Field>
      <Field label={t.access.lastName}><TextInput value={f.last} maxLength={80} onChange={(e) => setF({ ...f, last: e.target.value })} /></Field>
      <Field label={t.access.displayName}><TextInput value={f.display} maxLength={80} onChange={(e) => setF({ ...f, display: e.target.value })} /></Field>
      <div className="mt-2 flex gap-2">
        <Button onClick={async () => {
          const r = await adminActions.update(p.id, f.first.trim(), f.last.trim(), f.display.trim());
          onDone(r.ok ? { text: t.access.saved } : { text: r.error ?? t.access.error, error: true });
        }}>{t.access.save}</Button>
        <Button kind="secondary" onClick={() => onDone()}>{t.access.cancel}</Button>
      </div>
    </div>
  );
}
