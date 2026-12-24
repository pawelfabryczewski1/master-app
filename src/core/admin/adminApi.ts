// Data access for the administration screens. Reads go straight to the database (row-level
// security decides what comes back); changes go through checked functions that write the audit log.
import { roleName } from '../access/session';
import { useCallback, useEffect, useState } from 'react';
import { accessCall, getClient, rpc } from '../access/client';
import type { AccountStatus, Role } from '../access/permissions';

export interface UserRow {
  id: string; email: string; first_name: string; last_name: string; display_name: string; avatar: string | null;
  role_id: string; status: AccountStatus; pending_reason: string | null; created_at: string; last_login_at: string | null; last_activity_at: string | null;
}

export interface UserQuery {
  search: string; role: string; status: string; regFrom: string; regTo: string;
  activity: 'any' | 'd7' | 'd30' | 'older' | 'never';
  sort: 'name' | 'email' | 'role_id' | 'status' | 'created_at' | 'last_login_at' | 'last_activity_at'; dir: 'asc' | 'desc';
  page: number; pageSize: number;
}
export const DEFAULT_QUERY: UserQuery = { search: '', role: '', status: '', regFrom: '', regTo: '', activity: 'any', sort: 'created_at', dir: 'desc', page: 0, pageSize: 25 };

/** PostgREST's or() filter syntax needs commas, dots and parentheses kept out of the search text. */
export const cleanSearch = (s: string) => s.replace(/[,().*%\\]/g, ' ').trim().slice(0, 80);

export async function listUsers(q: UserQuery): Promise<{ rows: UserRow[]; total: number; error?: string }> {
  const c = await getClient();
  let r = c.from('profiles').select('id, email, first_name, last_name, display_name, avatar, role_id, status, pending_reason, created_at, last_login_at, last_activity_at', { count: 'exact' });
  const s = cleanSearch(q.search);
  if (s) r = r.or(`email.ilike.*${s}*,first_name.ilike.*${s}*,last_name.ilike.*${s}*,display_name.ilike.*${s}*`);
  if (q.role) r = r.eq('role_id', q.role);
  if (q.status) r = r.eq('status', q.status);
  if (q.regFrom) r = r.gte('created_at', new Date(`${q.regFrom}T00:00:00`).toISOString());
  if (q.regTo) r = r.lte('created_at', new Date(`${q.regTo}T23:59:59`).toISOString());
  const day = 86_400_000;
  if (q.activity === 'd7') r = r.gte('last_activity_at', new Date(Date.now() - 7 * day).toISOString());
  if (q.activity === 'd30') r = r.gte('last_activity_at', new Date(Date.now() - 30 * day).toISOString());
  if (q.activity === 'older') r = r.lt('last_activity_at', new Date(Date.now() - 30 * day).toISOString());
  if (q.activity === 'never') r = r.is('last_activity_at', null);
  const asc = q.dir === 'asc';
  if (q.sort === 'name') r = r.order('last_name', { ascending: asc }).order('first_name', { ascending: asc });
  else r = r.order(q.sort, { ascending: asc, nullsFirst: false });
  r = r.order('id').range(q.page * q.pageSize, q.page * q.pageSize + q.pageSize - 1);
  const { data, count, error } = await r;
  return { rows: (data as UserRow[]) ?? [], total: count ?? 0, error: error?.message };
}

export interface RoleInfo extends Role { permissions: string[] }
export async function loadRoles(): Promise<RoleInfo[]> {
  const c = await getClient();
  const [{ data: roles }, { data: rp }] = await Promise.all([
    c.from('roles').select('*').order('rank', { ascending: false }),
    c.from('role_permissions').select('role_id, permission_key'),
  ]);
  return ((roles as Role[]) ?? []).map((r) => ({ ...r, permissions: ((rp as { role_id: string; permission_key: string }[]) ?? []).filter((x) => x.role_id === r.id).map((x) => x.permission_key) }));
}

export function useRoles() {
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const reload = useCallback(() => { void loadRoles().then((list) => setRoles(list.map((r) => ({ ...r, name: roleName(r) })))); }, []);
  useEffect(reload, [reload]);
  return { roles, reload };
}

export type Stats = Record<'total' | 'active' | 'inactive' | 'suspended' | 'pending' | 'awaiting_approval' | 'pending_invitations' | 'new_30d' | 'recently_active_7d' | 'deletion_requests', number>;
export const loadStats = () => rpc<Stats | null>('admin_user_stats');

type Result = { ok?: boolean; error?: string; warning?: string };
export const adminActions = {
  invite: (email: string, role: string, first_name: string, last_name: string) => accessCall<Result>({ action: 'invite', email, role, first_name, last_name }),
  resend: (id: string) => accessCall<Result>({ action: 'resend', id }),
  revokeInvite: (id: string) => accessCall<Result>({ action: 'revoke_invite', id }),
  setStatus: (id: string, status: 'active' | 'suspended' | 'inactive', reason?: string, until?: string | null) => accessCall<Result>({ action: 'set_status', id, status, reason, until }),
  revokeSessions: (id: string) => accessCall<Result>({ action: 'revoke_sessions', id }),
  resetPassword: (id: string) => accessCall<Result>({ action: 'reset_password', id }),
  remove: (id: string) => accessCall<Result>({ action: 'delete', id }),
  changeRole: (id: string, role: string) => rpc<Result>('admin_change_role', { p_id: id, p_role: role }),
  update: (id: string, first: string, last: string, display: string) => rpc<Result>('admin_update_user', { p_id: id, p_first: first, p_last: last, p_display: display }),
  resolvePrivacy: (id: string, status: 'done' | 'rejected') => rpc<Result>('admin_resolve_privacy', { p_id: id, p_status: status }),
};

/** CSV for Excel: quoted cells, UTF-8 BOM. */
export function toCsv(rows: Record<string, unknown>[], cols: string[]): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
}
