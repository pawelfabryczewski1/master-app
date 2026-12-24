// Client-side rules (what the UI shows) and the shared validation used by
// the access Edge Function. The database rules themselves are tested in accessDb.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, canAssignRole, canManageUser, hasAdminAccess,
  localPermissions, routeAllowed, type Permission, type Role,
} from '../src/core/access/permissions';
import { homePath } from '../src/core/shell/nav';
import { banDuration, classifyLoginError, parseAccessAction, passwordProblems } from '../supabase/functions/_shared/access';
import { gateFor, type Me } from '../src/core/access/session';
import { readLinkFlow } from '../src/core/access/client';
import { cleanSearch, toCsv } from '../src/core/admin/adminApi';

const migration = readFileSync(new URL('../supabase/migrations/20261224000000_access.sql', import.meta.url), 'utf8');
const role = (id: string, rank: number): Role => ({ id, name: id, description: '', rank, is_system: true });
const ROLES = { super_admin: role('super_admin', 100), admin: role('admin', 80), coach: role('coach', 50), user: role('user', 20), viewer: role('viewer', 10) };
const canWith = (perms: Iterable<string>) => { const s = new Set(perms); return (p: Permission) => s.has(p); };

describe('permission catalogue', () => {
  it('matches the database seed exactly', () => {
    const seeded = [...migration.matchAll(/^\s+\('([a-z_]+\.[a-z_]+)',\s+'/gm)].map((m) => m[1]);
    expect(new Set(seeded)).toEqual(new Set(PERMISSIONS));
  });

  it('gives built-in roles the same defaults as the migration', () => {
    for (const r of ['admin', 'coach', 'user', 'viewer']) {
      const block = new RegExp(`'${r}', jsonb_build_array\\(([^)]*)\\)`).exec(migration)![1];
      const keys = [...block.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]);
      expect(new Set(keys), r).toEqual(new Set(DEFAULT_ROLE_PERMISSIONS[r]));
    }
  });

  it('keeps standard users, coaches and viewers out of administration', () => {
    for (const r of ['coach', 'user', 'viewer']) {
      expect(DEFAULT_ROLE_PERMISSIONS[r].some((p) => ADMIN_PERMISSIONS.includes(p)), r).toBe(false);
      expect(hasAdminAccess(canWith(DEFAULT_ROLE_PERMISSIONS[r]))).toBe(false);
    }
    expect(hasAdminAccess(canWith(DEFAULT_ROLE_PERMISSIONS.admin))).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.admin).not.toContain('system.security');
  });
});

describe('navigation and screens by role', () => {
  it('hides what a viewer may not use, also in modules', () => {
    const viewer = canWith(DEFAULT_ROLE_PERMISSIONS.viewer);
    expect(routeAllowed('/notes', viewer)).toBe(true);
    expect(routeAllowed('/notes/abc', viewer)).toBe(true);
    expect(routeAllowed('/notes-shared', viewer)).toBe(false);
    expect(routeAllowed('/today', viewer)).toBe(false);
    expect(routeAllowed('/settings', viewer)).toBe(true);
    expect(routeAllowed('/account', viewer)).toBe(true);
  });

  it('keeps administration screens to the right permissions', () => {
    const user = canWith(DEFAULT_ROLE_PERMISSIONS.user);
    const coach = canWith(DEFAULT_ROLE_PERMISSIONS.coach);
    const admin = canWith(DEFAULT_ROLE_PERMISSIONS.admin);
    const sa = canWith(PERMISSIONS);
    for (const path of ['/admin/users', '/admin/users/x', '/admin/audit', '/admin/settings', '/admin/invitations']) {
      expect(routeAllowed(path, user), path).toBe(false);
    }
    expect(routeAllowed('/admin/users', coach)).toBe(false);
    expect(routeAllowed('/admin/settings', admin)).toBe(false);
    expect(routeAllowed('/admin/audit', admin)).toBe(true);
    expect(routeAllowed('/admin/settings', sa)).toBe(true);
  });

  it('sends everyone to the first screen they may open', () => {
    expect(homePath(canWith(DEFAULT_ROLE_PERMISSIONS.user))).toBe('/today');
    expect(homePath(canWith(DEFAULT_ROLE_PERMISSIONS.viewer))).toBe('/notes');
    expect(homePath(canWith([]))).toBe('/settings');
  });

  it('without accounts gives what a standard user may do, with the modules, and no administration', () => {
    const here = localPermissions();
    expect([...here].sort()).toEqual([...DEFAULT_ROLE_PERMISSIONS.user, 'notes.share'].sort());
    expect(hasAdminAccess(canWith(here))).toBe(false);
  });
});

describe('role assignment rules (mirror of the database)', () => {
  const adminPerms = new Set<string>(DEFAULT_ROLE_PERMISSIONS.admin);
  it('lets a Super Admin give any role', () => {
    expect(canAssignRole(ROLES.super_admin, new Set(PERMISSIONS), ROLES.super_admin, [...PERMISSIONS])).toBe(true);
  });
  it('stops administrators giving their own rank or above, or permissions they lack', () => {
    expect(canAssignRole(ROLES.admin, adminPerms, ROLES.admin, DEFAULT_ROLE_PERMISSIONS.admin)).toBe(false);
    expect(canAssignRole(ROLES.admin, adminPerms, ROLES.super_admin, [...PERMISSIONS])).toBe(false);
    expect(canAssignRole(ROLES.admin, adminPerms, ROLES.coach, DEFAULT_ROLE_PERMISSIONS.coach)).toBe(true);
    expect(canAssignRole(ROLES.admin, adminPerms, role('auditor', 30), ['system.security'])).toBe(false);
  });
  it('stops changing your own account or a senior one', () => {
    expect(canManageUser({ id: 'a', role: ROLES.admin }, { id: 'a', role: ROLES.admin })).toBe(false);
    expect(canManageUser({ id: 'a', role: ROLES.admin }, { id: 'b', role: ROLES.super_admin })).toBe(false);
    expect(canManageUser({ id: 'a', role: ROLES.admin }, { id: 'b', role: ROLES.admin })).toBe(false);
    expect(canManageUser({ id: 'a', role: ROLES.admin }, { id: 'b', role: ROLES.user })).toBe(true);
    expect(canManageUser({ id: 'a', role: ROLES.super_admin }, { id: 'b', role: ROLES.super_admin })).toBe(true);
  });
});

describe('sign-in screens', () => {
  const me = (patch: Partial<Me['profile']> = {}, extra: Partial<Me> = {}): Me => ({
    profile: { id: 'u', email: 'a@b.c', first_name: '', last_name: '', display_name: '', avatar: null, role_id: 'user', status: 'active', pending_reason: null,
      status_reason: null, email_verified: true, created_at: '', last_login_at: null, last_activity_at: null, terms_accepted_at: null, privacy_accepted_at: null, suspended_until: null, ...patch },
    role: ROLES.user, permissions: ['content.view'], session_ok: true, mfa_ok: true, mfa_required: false, idle_timeout_minutes: 0, preferences: null, ...extra,
  });
  it('picks the right screen for each account state', () => {
    expect(gateFor(null, null)).toBe('signedOut');
    expect(gateFor(me(), null)).toBe('ready');
    expect(gateFor(me({ status: 'suspended' }), null)).toBe('blocked');
    expect(gateFor(me({ status: 'inactive' }), 'recovery')).toBe('blocked');
    expect(gateFor(me({ status: 'pending', pending_reason: 'invitation' }), 'invite')).toBe('setPassword');
    expect(gateFor(me({ status: 'pending', pending_reason: 'approval' }), null)).toBe('pending');
    expect(gateFor(me(), 'recovery')).toBe('setPassword');
    expect(gateFor(me({}, { mfa_ok: false }), null, { current: 'aal1', next: 'aal2' })).toBe('mfa');
    expect(gateFor(me({}, { mfa_ok: false, mfa_required: true }), null, { current: 'aal1', next: 'aal1' })).toBe('mfaEnroll');
    expect(gateFor(me({}, { session_ok: false }), null)).toBe('signedOut');
  });
  it('reads what an email link was for, and its errors', () => {
    expect(readLinkFlow('#access_token=x&type=invite')).toEqual({ flow: 'invite' });
    expect(readLinkFlow('#access_token=x&type=recovery')).toEqual({ flow: 'recovery' });
    expect(readLinkFlow('#error=access_denied&error_description=Email+link+is+invalid+or+has+expired').error).toBe('Email link is invalid or has expired');
    expect(readLinkFlow('')).toEqual({ flow: null });
  });
});

describe('access function input', () => {
  it('checks passwords against the deploy-time rule', () => {
    expect(passwordProblems('short', 10)).toEqual(expect.arrayContaining(['at least 10 characters', 'an upper-case letter', 'a digit']));
    expect(passwordProblems('LongEnough123', 10)).toEqual([]);
    expect(passwordProblems('LongEnough123', 10, 'lower_upper_digits_symbols')).toEqual(['a symbol']);
    expect(passwordProblems('abcdefghij', 8, 'none')).toEqual([]);
  });
  it('validates every action and refuses anything else', () => {
    expect(parseAccessAction({ action: 'login', email: ' A@B.co ', password: 'x' })).toEqual({ action: 'login', email: 'a@b.co', password: 'x' });
    expect(parseAccessAction({ action: 'login', email: 'nope', password: 'x' })).toBeTypeOf('string');
    expect(parseAccessAction({ action: 'invite', email: 'a@b.co', role: 'Super Admin' })).toBeTypeOf('string');
    expect(parseAccessAction({ action: 'invite', email: 'a@b.co', role: 'coach' })).toMatchObject({ action: 'invite', role: 'coach' });
    expect(parseAccessAction({ action: 'set_status', id: '00000000-0000-0000-0000-000000000000', status: 'deleted' })).toBeTypeOf('string');
    expect(parseAccessAction({ action: 'delete', id: "1' or '1'='1" })).toBeTypeOf('string');
    expect(parseAccessAction({ action: 'drop_table' })).toBe('unknown action');
    expect(parseAccessAction(null)).toBeTypeOf('string');
  });
  it('sorts sign-in errors without counting blocked accounts as failed guesses', () => {
    expect(classifyLoginError(400, 'Invalid login credentials')).toMatchObject({ code: 'invalid', countsAsFailure: true });
    expect(classifyLoginError(400, 'Email not confirmed')).toMatchObject({ code: 'unconfirmed', countsAsFailure: false });
    expect(classifyLoginError(403, 'This account is suspended. Contact your administrator.')).toMatchObject({ code: 'blocked' });
    expect(classifyLoginError(400, 'User is banned')).toMatchObject({ code: 'blocked' });
    expect(classifyLoginError(429, 'Request rate limit reached')).toMatchObject({ code: 'rate_limited' });
  });
  it('bans in Supabase Auth for as long as the suspension', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect(banDuration('active')).toBe('none');
    expect(banDuration('suspended', '2026-12-22T12:00:00Z', now)).toBe('24h');
    expect(banDuration('suspended', null, now)).toBe('876000h');
    expect(banDuration('inactive', '2026-12-22T12:00:00Z', now)).toBe('876000h');
  });
});

describe('admin screens helpers', () => {
  it('keeps search text out of the filter syntax', () => {
    expect(cleanSearch('ann),role_id.eq.super_admin')).not.toMatch(/[(),]/);
  });
  it('writes CSV that Excel opens safely', () => {
    const csv = toCsv([{ a: '=HYPERLINK("x")', b: 'plain', c: { x: 1 } }], ['a', 'b', 'c']);
    expect(csv.startsWith('\uFEFFa,b,c\r\n')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('plain');
  });
});
