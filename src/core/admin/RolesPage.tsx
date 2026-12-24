// Administration → Roles & permissions: the permission matrix, and custom roles (Super Admin).
import { Fragment, useEffect, useState } from 'react';
import { getClient, rpc } from '../access/client';
import { groupPermissions } from '../access/permissions';
import { refreshMe, useCan } from '../access/session';
import { t } from '../i18n';
import { Sheet } from '../ui/Sheet';
import { AdminLayout } from './AdminLayout';
import { useRoles, type RoleInfo } from './adminApi';
import { Button, ConfirmAction, Field, Notice, TextInput } from './ui';

interface Perm { key: string; module: string; label: string; sort: number }

export function RolesPage() {
  const { roles, reload } = useRoles();
  const [perms, setPerms] = useState<Perm[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [edit, setEdit] = useState<RoleInfo | 'new'>();
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const canRoles = useCan('system.roles');
  const canPerms = useCan('system.permissions');
  const canEdit = canRoles && canPerms;
  const canSeeUsers = useCan('users.view');

  useEffect(() => {
    void (async () => {
      const c = await getClient();
      const { data } = await c.from('permissions').select('*');
      setPerms((data as Perm[]) ?? []);
      if (canSeeUsers) {
        const { data: rows } = await c.from('profiles').select('role_id');
        const n: Record<string, number> = {};
        for (const r of (rows as { role_id: string }[]) ?? []) n[r.role_id] = (n[r.role_id] ?? 0) + 1;
        setCounts(n);
      }
    })();
  }, [roles, canSeeUsers]);

  const groups = groupPermissions(perms);
  return (
    <AdminLayout need={['system.roles', 'users.change_role']} title={t.access.sections.roles} subtitle={canEdit ? t.access.rolesHelp : t.access.readOnlyRoles}
      actions={canEdit && <Button onClick={() => setEdit('new')}>+ {t.access.newRole}</Button>}>
      <Notice msg={msg?.text} kind={msg?.error ? 'error' : 'info'} />
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((r) => (
          <button key={r.id} disabled={!canEdit || r.id === 'super_admin'} onClick={() => setEdit(r)} className="rounded-2xl bg-surface p-4 text-left disabled:cursor-default">
            <span className="flex items-baseline justify-between gap-2"><span className="text-lg font-semibold">{r.name}</span><span className="text-sm text-muted">{canSeeUsers ? t.access.users(counts[r.id] ?? 0) : ''}</span></span>
            <span className="block text-sm text-muted">{r.description}</span>
            <span className="mt-1 block text-xs text-muted">{r.id} · {t.access.roleFacts(r.rank, r.is_system, r.permissions.length)}</span>
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface">
            <tr>
              <th className="p-2 text-left">{t.access.permissions}</th>
              {roles.map((r) => <th key={r.id} className="p-2 text-center font-semibold">{r.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map(([module, list]) => (
              <Fragment key={module}>
                <tr className="bg-surface-2"><th colSpan={roles.length + 1} className="p-2 text-left font-semibold">{module}</th></tr>
                {list.map((p) => (
                  <tr key={p.key} className="border-t border-line">
                    <td className="p-2">{p.label}<span className="block text-xs text-muted">{p.key}</span></td>
                    {roles.map((r) => (
                      <td key={r.id} className="p-2 text-center">
                        <input type="checkbox" aria-label={`${r.name}: ${p.label}`} checked={r.permissions.includes(p.key)}
                          disabled={!canEdit || r.id === 'super_admin'}
                          onChange={async (e) => {
                            const next = e.target.checked ? [...r.permissions, p.key] : r.permissions.filter((k) => k !== p.key);
                            const res = await rpc('admin_save_role', { p_id: r.id, p_name: r.name, p_description: r.description, p_rank: r.rank, p_permissions: next });
                            setMsg(res.ok ? { text: t.access.saved } : { text: res.error ?? t.access.error, error: true });
                            reload(); void refreshMe();
                          }} className="size-5 accent-[var(--color-accent)]" />
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted">{t.access.superAdminLocked}</p>

      {edit && <RoleSheet role={edit === 'new' ? null : edit} groups={groups} onClose={() => setEdit(undefined)}
        onSaved={(m) => { setEdit(undefined); setMsg(m); reload(); void refreshMe(); }} />}
    </AdminLayout>
  );
}

function RoleSheet({ role, groups, onClose, onSaved }: { role: RoleInfo | null; groups: [string, Perm[]][]; onClose: () => void; onSaved: (m: { text: string; error?: boolean }) => void }) {
  const [f, setF] = useState({ id: role?.id ?? '', name: role?.name ?? '', description: role?.description ?? '', rank: role?.rank ?? 30, perms: new Set(role?.permissions ?? ['content.view']) });
  const [err, setErr] = useState<string>();
  const [del, setDel] = useState(false);
  const toggle = (k: string) => { const s = new Set(f.perms); if (s.has(k)) s.delete(k); else s.add(k); setF({ ...f, perms: s }); };
  return (
    <Sheet title={role ? `${t.access.editRole}: ${role.name}` : t.access.newRole} onClose={onClose}>
      {!role && <Field label={t.access.roleId}><TextInput value={f.id} maxLength={40} autoCapitalize="none" onChange={(e) => setF({ ...f, id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} /></Field>}
      <Field label={t.access.roleName}><TextInput value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label={t.access.roleDescription}><TextInput value={f.description} maxLength={300} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      {!role?.is_system && <Field label={t.access.roleRank}><TextInput type="number" min={1} max={99} value={f.rank} onChange={(e) => setF({ ...f, rank: Number(e.target.value) })} /></Field>}
      <h3 className="mt-2 font-semibold">{t.access.permissions}</h3>
      {groups.map(([module, list]) => (
        <fieldset key={module} className="mt-2">
          <legend className="text-sm font-semibold text-muted">{module}</legend>
          {list.map((p) => (
            <label key={p.key} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={f.perms.has(p.key)} onChange={() => toggle(p.key)} className="size-5 accent-[var(--color-accent)]" />
              <span>{p.label}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <Notice kind="error" msg={err} />
      <div className="my-4 grid gap-2">
        <Button disabled={!f.name || (!role && f.id.length < 2)} onClick={async () => {
          const r = await rpc('admin_save_role', { p_id: role?.id ?? f.id, p_name: f.name.trim(), p_description: f.description.trim(), p_rank: f.rank, p_permissions: [...f.perms] });
          if (r.ok) onSaved({ text: t.access.saved }); else setErr(r.error ?? t.access.error);
        }}>{t.access.save}</Button>
        {role && !role.is_system && <Button kind="danger" onClick={() => setDel(true)}>{t.access.deleteRole}</Button>}
      </div>
      {del && role && <ConfirmAction title={t.access.deleteRole} body={role.name} confirmLabel={t.access.deleteRole} danger onCancel={() => setDel(false)}
        onConfirm={async () => {
          const r = await rpc('admin_delete_role', { p_id: role.id });
          setDel(false);
          if (r.ok) onSaved({ text: t.access.saved }); else setErr(r.error ?? t.access.error);
        }} />}
    </Sheet>
  );
}
