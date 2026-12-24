// Client side of role-based access: which permission each screen and action needs, and the same
// assignment rules the database enforces (so the UI only offers what will be allowed).
// The database is the authority; this file only decides what to show.
import { matchPath } from 'react-router-dom';
import { PERMISSIONS, SYSTEM_ROLES, type Permission } from '../../../supabase/functions/_shared/access.ts';
import { modules } from '../modules';

export { PERMISSIONS, type Permission };
export type { AccountStatus, PasswordRule } from '../../../supabase/functions/_shared/access.ts';
export { passwordProblems, isEmail } from '../../../supabase/functions/_shared/access.ts';

export interface Role { id: string; name: string; description: string; rank: number; is_system: boolean }

/** Permissions that make a role administrative (never given by self-registration or as default). */
export const ADMIN_PERMISSIONS: Permission[] = ['users.view', 'users.create', 'users.edit', 'users.delete', 'users.change_role', 'users.suspend',
  'system.settings', 'system.security', 'system.roles', 'system.permissions', 'system.audit'];

const CONTENT: Permission[] = ['content.view', 'content.create', 'content.edit', 'content.publish'];
/** What the built-in roles may do in the base (mirror of the migration; used without accounts, and by tests). */
export const DEFAULT_ROLE_PERMISSIONS: Record<(typeof SYSTEM_ROLES)[number], Permission[]> = {
  super_admin: [...PERMISSIONS],
  admin: ['users.view', 'users.create', 'users.edit', 'users.delete', 'users.change_role', 'users.suspend',
    ...CONTENT, 'content.delete', 'media.upload_images', 'media.upload_videos', 'media.replace', 'media.delete',
    'personal.use', 'reports.user_analytics', 'system.audit'],
  coach: [...CONTENT, 'media.upload_images', 'media.upload_videos', 'media.replace', 'personal.use'],
  user: ['content.view', 'personal.use'],
  viewer: ['content.view'],
};

/**
 * Without accounts, and for guests: what a standard user may do, on this device only. Modules add
 * what they give that role.
 */
export function localPermissions(): Set<Permission> {
  const own = modules().flatMap((m) => m.permissions ?? []).filter((p) => p.roles.includes('user')).map((p) => p.key);
  return new Set([...DEFAULT_ROLE_PERMISSIONS.user, ...own]);
}

export type Can = (p: Permission) => boolean;
export const allows = (need: Permission | Permission[] | undefined, can: Can) => !need || (Array.isArray(need) ? need.some(can) : can(need));

/** Screens of the base that need a permission (the first match wins). */
const CORE_ROUTES: [RegExp, Permission | Permission[]][] = [
  [/^\/today/, 'personal.use'],
  [/^\/admin\/(users|invitations)/, 'users.view'],
  [/^\/admin\/roles/, ['system.roles', 'users.change_role', 'users.view']],
  [/^\/admin\/audit/, 'system.audit'],
  [/^\/admin\/settings/, ['system.settings', 'system.security']],
];

export function routeAllowed(path: string, can: Can): boolean {
  const core = CORE_ROUTES.find(([re]) => re.test(path));
  if (core) return allows(core[1], can);
  // A path can fit two patterns ('/notes/new' and '/notes/:id'): the exact one counts, as in the router.
  const fit = modules().flatMap((m) => m.routes ?? []).filter((r) => matchPath(r.path, path));
  const best = fit.find((r) => !r.path.includes(':') && !r.path.includes('*')) ?? fit[0];
  return allows(best?.need, can);
}

/** Administration sections and what opens each. */
export const ADMIN_SECTIONS: { path: string; need: Permission[] }[] = [
  { path: '/admin/users', need: ['users.view'] },
  { path: '/admin/roles', need: ['system.roles', 'users.change_role'] },
  { path: '/admin/invitations', need: ['users.view'] },
  { path: '/admin/audit', need: ['system.audit'] },
  { path: '/admin/settings', need: ['system.settings', 'system.security'] },
];
export const hasAdminAccess = (can: (p: Permission) => boolean) => ADMIN_SECTIONS.some((s) => s.need.some(can));

/** Same rule as the database's _can_assign: Super Admin any; others a lower rank and a subset of their own permissions. */
export function canAssignRole(myRole: Role, myPerms: Set<string>, role: Role, rolePerms: string[]): boolean {
  if (myRole.id === 'super_admin') return true;
  if (role.rank >= myRole.rank) return false;
  return rolePerms.every((p) => myPerms.has(p));
}

/** Same rule as the database's _can_manage: not yourself; lower rank unless you are Super Admin. */
export function canManageUser(me: { id: string; role: Role }, target: { id: string; role: Role }): boolean {
  if (me.id === target.id) return false;
  return me.role.id === 'super_admin' || target.role.rank < me.role.rank;
}

/** Permissions grouped by module, for the role editor. */
export function groupPermissions<T extends { key: string; module: string; sort: number }>(list: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const p of [...list].sort((a, b) => a.sort - b.sort)) m.set(p.module, [...(m.get(p.module) ?? []), p]);
  return [...m.entries()];
}
