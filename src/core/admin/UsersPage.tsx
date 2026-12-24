// Administration → User management: KPIs, searchable / filterable / sortable table, bulk actions, invite.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { canAssignRole, canManageUser } from '../access/permissions';
import { useAccess, useCan, usePermissions } from '../access/session';
import { t } from '../i18n';
import { session } from '../storage';
import { Sheet } from '../ui/Sheet';
import { AdminLayout } from './AdminLayout';
import { DEFAULT_QUERY, adminActions, listUsers, loadStats, useRoles, type RoleInfo, type Stats, type UserQuery, type UserRow } from './adminApi';
import { Avatar, Button, ConfirmAction, Field, Notice, Select, StatusBadge, TextInput, fullName, when } from './ui';

type SortKey = UserQuery['sort'];

export function UsersPage() {
  const navigate = useNavigate();
  const { roles } = useRoles();
  const canCreate = useCan('users.create');
  const [q, setQ] = useState<UserQuery>(() => ({ ...DEFAULT_QUERY, ...session.json<Partial<UserQuery>>('admin-users-q') }));
  const [data, setData] = useState<{ rows: UserRow[]; total: number; error?: string }>({ rows: [], total: 0 });
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [inviting, setInviting] = useState(false);
  const [msg, setMsg] = useState<string>();
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);

  useEffect(() => {
    session.set('admin-users-q', JSON.stringify(q));
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => void listUsers(q).then((d) => { if (live) { setData(d); setLoading(false); } }), q.search ? 250 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [q, tick]);
  useEffect(() => { void loadStats().then(setStats); }, [tick]);

  const set = (patch: Partial<UserQuery>) => setQ((old) => ({ ...old, page: 0, ...patch }));
  const sortBy = (k: SortKey) => setQ((old) => ({ ...old, sort: k, dir: old.sort === k && old.dir === 'desc' ? 'asc' : 'desc' }));
  const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
  const from = data.total ? q.page * q.pageSize + 1 : 0;
  const to = Math.min(data.total, (q.page + 1) * q.pageSize);

  return (
    <AdminLayout need={['users.view']} title={t.access.sections.users}
      actions={canCreate && <Button onClick={() => setInviting(true)}>+ {t.access.invite}</Button>}>
      {stats && <Kpis stats={stats} onPick={(f) => set(f)} />}

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2"><TextInput type="search" placeholder={t.access.searchUsers} aria-label={t.access.searchUsers} value={q.search} onChange={(e) => set({ search: e.target.value })} /></div>
        <Select label={t.access.role} value={q.role} onChange={(role) => set({ role })} options={[['', t.access.allRoles], ...roles.map((r) => [r.id, r.name] as [string, string])]} />
        <Select label={t.access.status} value={q.status} onChange={(status) => set({ status })} options={[['', t.access.allStatuses], ...(Object.entries(t.access.statuses) as [string, string][])]} />
        <Select label={t.access.lastActivity} value={q.activity} onChange={(a) => set({ activity: a as UserQuery['activity'] })} options={Object.entries(t.access.activity).map(([k, v]) => [k, `${t.access.lastActivity}: ${v}`] as [string, string])} />
        <div className="grid grid-cols-2 gap-2">
          <TextInput type="date" aria-label={`${t.access.registered} ${t.access.from}`} title={`${t.access.registered} ${t.access.from}`} value={q.regFrom} onChange={(e) => set({ regFrom: e.target.value })} />
          <TextInput type="date" aria-label={`${t.access.registered} ${t.access.to}`} title={`${t.access.registered} ${t.access.to}`} value={q.regTo} onChange={(e) => set({ regTo: e.target.value })} />
        </div>
      </div>

      {selected.size > 0 && <BulkBar ids={[...selected]} rows={data.rows} roles={roles} onDone={(m) => { setMsg(m); setSelected(new Set()); reload(); }} onClear={() => setSelected(new Set())} />}
      <div className="mt-2"><Notice msg={msg} /></div>
      <Notice kind="error" msg={data.error} />

      {/* Desktop and tablet: table. Phone: cards. */}
      <div className="mt-3 hidden overflow-x-auto rounded-2xl border border-line md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="w-10 p-3"><input type="checkbox" aria-label={t.access.selectAll} checked={data.rows.length > 0 && data.rows.every((r) => selected.has(r.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set(data.rows.map((r) => r.id)) : new Set())} className="size-5 accent-[var(--color-accent)]" /></th>
              <Th k="name" q={q} onSort={sortBy}>{t.access.cols.user}</Th>
              <Th k="email" q={q} onSort={sortBy}>{t.access.cols.email}</Th>
              <Th k="role_id" q={q} onSort={sortBy}>{t.access.cols.role}</Th>
              <Th k="status" q={q} onSort={sortBy}>{t.access.cols.status}</Th>
              <Th k="created_at" q={q} onSort={sortBy}>{t.access.cols.created_at}</Th>
              <Th k="last_login_at" q={q} onSort={sortBy}>{t.access.cols.last_login_at}</Th>
              <Th k="last_activity_at" q={q} onSort={sortBy}>{t.access.cols.last_activity_at}</Th>
              <th className="p-3"><span className="sr-only">{t.access.cols.actions}</span></th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((u) => (
              <tr key={u.id} className="border-t border-line hover:bg-surface">
                <td className="p-3"><input type="checkbox" aria-label={`Select ${u.email}`} checked={selected.has(u.id)} onChange={() => setSelected(toggle(selected, u.id))} className="size-5 accent-[var(--color-accent)]" /></td>
                <td className="p-3"><Link to={`/admin/users/${u.id}`} className="flex items-center gap-2 font-semibold"><Avatar src={u.avatar} name={fullName(u)} size={32} />{fullName(u)}</Link></td>
                <td className="p-3">{u.email}</td>
                <td className="p-3">{roleName(u.role_id)}</td>
                <td className="p-3"><StatusBadge status={u.status} reason={u.pending_reason} /></td>
                <td className="whitespace-nowrap p-3">{when(u.created_at)}</td>
                <td className="whitespace-nowrap p-3">{when(u.last_login_at)}</td>
                <td className="whitespace-nowrap p-3">{when(u.last_activity_at)}</td>
                <td className="p-3"><Link to={`/admin/users/${u.id}`} className="whitespace-nowrap font-semibold text-accent">{t.access.manage} ›</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 md:hidden">
        {data.rows.map((u) => (
          <li key={u.id} className="flex items-center gap-3 border-b border-line py-2">
            <input type="checkbox" aria-label={`Select ${u.email}`} checked={selected.has(u.id)} onChange={() => setSelected(toggle(selected, u.id))} className="size-6 shrink-0 accent-[var(--color-accent)]" />
            <button onClick={() => navigate(`/admin/users/${u.id}`)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left">
              <Avatar src={u.avatar} name={fullName(u)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{fullName(u)}</span>
                <span className="block truncate text-sm text-muted">{u.email}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted"><StatusBadge status={u.status} reason={u.pending_reason} />{roleName(u.role_id)} · {t.access.lastActivity} {when(u.last_activity_at)}</span>
              </span>
              <span aria-hidden className="text-muted">›</span>
            </button>
          </li>
        ))}
      </ul>
      {!loading && data.rows.length === 0 && <p className="py-6 text-center text-muted">{t.access.noAudit}</p>}
      {loading && <p className="py-4 text-center text-muted" role="status">{t.access.loading}</p>}

      <div className="mt-4 flex items-center justify-between gap-2">
        <Button kind="secondary" disabled={q.page === 0} onClick={() => setQ({ ...q, page: q.page - 1 })}>{t.access.prev}</Button>
        <span className="text-sm text-muted">{t.access.page(from, to, data.total)}</span>
        <Button kind="secondary" disabled={to >= data.total} onClick={() => setQ({ ...q, page: q.page + 1 })}>{t.access.next}</Button>
      </div>

      {inviting && <InviteSheet roles={roles} onClose={() => setInviting(false)} onSent={(m) => { setMsg(m); setInviting(false); reload(); }} />}
    </AdminLayout>
  );
}

const toggle = (s: Set<string>, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };

function Th({ k, q, onSort, children }: { k: SortKey; q: UserQuery; onSort: (k: SortKey) => void; children: string }) {
  const active = q.sort === k;
  return (
    <th className="p-3" aria-sort={active ? (q.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => onSort(k)} className={`whitespace-nowrap font-semibold ${active ? 'text-text' : ''}`}>{children} {active ? (q.dir === 'asc' ? '▲' : '▼') : ''}</button>
    </th>
  );
}

function Kpis({ stats, onPick }: { stats: Stats; onPick: (f: Partial<UserQuery>) => void }) {
  const items: [keyof typeof t.access.kpi, Partial<UserQuery> | null][] = [
    ['total', { status: '', activity: 'any' }], ['active', { status: 'active' }], ['inactive', { status: 'inactive' }],
    ['suspended', { status: 'suspended' }], ['pending_invitations', null], ['awaiting_approval', { status: 'pending' }],
    ['new_30d', { regFrom: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10) }], ['recently_active_7d', { activity: 'd7' }],
    ['deletion_requests', null],
  ];
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-3 gap-2 lg:grid-cols-5">
      {items.map(([k, f]) => (
        <button key={k} onClick={() => (f ? onPick(f) : k === 'pending_invitations' ? navigate('/admin/invitations') : undefined)}
          className="rounded-2xl bg-surface p-2 text-left sm:p-3">
          <span className="block text-xl font-bold tabular-nums sm:text-2xl">{stats[k]}</span>
          <span className="block text-xs leading-tight text-muted sm:text-sm">{t.access.kpi[k]}</span>
        </button>
      ))}
    </div>
  );
}

function BulkBar({ ids, rows, roles, onDone, onClear }: { ids: string[]; rows: UserRow[]; roles: RoleInfo[]; onDone: (msg: string) => void; onClear: () => void }) {
  const canSuspend = useCan('users.suspend');
  const canRole = useCan('users.change_role');
  const perms = usePermissions();
  const me = useAccess((s) => s.me);
  const [confirm, setConfirm] = useState<{ kind: 'suspended' | 'active' | 'inactive' } | { role: string }>();
  const [role, setRole] = useState('');
  const myRole = roles.find((r) => r.id === me?.role.id);
  const assignable = myRole ? roles.filter((r) => canAssignRole(myRole, perms, r, r.permissions)) : [];
  async function run(fn: (id: string) => Promise<{ ok?: boolean }>) {
    let ok = 0, failed = 0;
    for (const id of ids) ((await fn(id)).ok ? ok++ : failed++);
    onDone(t.access.bulkDone(ok, failed));
  }
  const emails = rows.filter((r) => ids.includes(r.id)).map((r) => r.email).join(', ');
  return (
    <div className="sticky top-40 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-3">
      <span className="font-semibold">{t.access.selected(ids.length)}</span>
      {canSuspend && <>
        <Button kind="secondary" onClick={() => setConfirm({ kind: 'suspended' })}>{t.access.bulk.suspend}</Button>
        <Button kind="secondary" onClick={() => setConfirm({ kind: 'active' })}>{t.access.bulk.reactivate}</Button>
        <Button kind="secondary" onClick={() => setConfirm({ kind: 'inactive' })}>{t.access.bulk.deactivate}</Button>
      </>}
      {canRole && <div className="flex gap-2">
        <Select label={t.access.bulk.role} value={role} onChange={setRole} options={[['', t.access.bulk.role], ...assignable.map((r) => [r.id, r.name] as [string, string])]} />
        <Button kind="secondary" disabled={!role} onClick={() => setConfirm({ role })}>OK</Button>
      </div>}
      <button onClick={onClear} className="ml-auto min-h-11 px-3 text-muted">✕</button>
      {confirm && (
        <ConfirmAction
          title={'role' in confirm ? t.access.act.changeRole : t.access.bulk[confirm.kind === 'suspended' ? 'suspend' : confirm.kind === 'active' ? 'reactivate' : 'deactivate']}
          body={'role' in confirm ? t.access.confirm.role(emails, roles.find((r) => r.id === confirm.role)?.name ?? confirm.role)
            : confirm.kind === 'suspended' ? t.access.confirm.suspend(emails) : confirm.kind === 'inactive' ? t.access.confirm.deactivate(emails) : t.access.confirm.reactivate(emails)}
          confirmLabel={t.access.confirmAction} danger={!('role' in confirm) && confirm.kind !== 'active'} reason={!('role' in confirm) && confirm.kind !== 'active'}
          onCancel={() => setConfirm(undefined)}
          onConfirm={async ({ reason }) => {
            const c = confirm; setConfirm(undefined);
            await run((id) => ('role' in c ? adminActions.changeRole(id, c.role) : adminActions.setStatus(id, c.kind, reason)));
          }} />
      )}
    </div>
  );
}

export function InviteSheet({ roles, onClose, onSent }: { roles: RoleInfo[]; onClose: () => void; onSent: (msg: string) => void }) {
  const me = useAccess((s) => s.me);
  const perms = usePermissions();
  const myRole = roles.find((r) => r.id === me?.role.id);
  const assignable = useMemo(() => (myRole ? roles.filter((r) => canAssignRole(myRole, perms, r, r.permissions)) : []), [roles, myRole, perms]);
  const [f, setF] = useState({ email: '', first: '', last: '', role: 'user' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  return (
    <Sheet title={t.access.inviteTitle} onClose={onClose}>
      <p className="text-sm text-muted">{t.access.inviteHelp}</p>
      <Field label={t.access.email}><TextInput type="email" autoCapitalize="none" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t.access.firstName}><TextInput value={f.first} maxLength={80} onChange={(e) => setF({ ...f, first: e.target.value })} /></Field>
        <Field label={t.access.lastName}><TextInput value={f.last} maxLength={80} onChange={(e) => setF({ ...f, last: e.target.value })} /></Field>
      </div>
      <Field label={t.access.role}><Select label={t.access.role} value={f.role} onChange={(role) => setF({ ...f, role })} options={assignable.map((r) => [r.id, r.name] as [string, string])} /></Field>
      <Notice kind="error" msg={err} />
      <Button className="my-4 w-full" disabled={busy || !f.email} onClick={async () => {
        setBusy(true); setErr(undefined);
        const r = await adminActions.invite(f.email.trim(), f.role, f.first.trim(), f.last.trim());
        setBusy(false);
        if (r.ok) onSent(t.access.invited(f.email.trim())); else setErr(r.error ?? t.access.error);
      }}>{t.access.sendInvite}</Button>
    </Sheet>
  );
}

/** Used by the user detail page too. */
export { canManageUser };
