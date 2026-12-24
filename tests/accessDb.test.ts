// Security tests for the User Access Management database (supabase/migrations/*_access.sql),
// run against a real PostgreSQL with a small stand-in for Supabase's auth schema.
// Needs TEST_PG (e.g. postgres://postgres@localhost:5432/postgres, a superuser);
// skipped when it is not set. CI sets it (see .github/workflows/deploy.yml).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const PG_URL = process.env.TEST_PG;
const MIGRATION = readFileSync(new URL('../supabase/migrations/20261224000000_access.sql', import.meta.url), 'utf8');
const STUB = readFileSync(new URL('./fixtures/supabase-stub.sql', import.meta.url), 'utf8');

interface Who { id: string; session: string; aal?: 'aal1' | 'aal2' }

describe.skipIf(!PG_URL)('access database', () => {
  let admin: pg.Client;
  let db: pg.Client;
  const dbName = `access_test_${Date.now()}`;

  /** Runs SQL as postgres (the owner, like the dashboard or a migration). */
  const sql = async (q: string, params: unknown[] = []) => (await db.query(q, params)).rows;
  /** Runs SQL as a signed-in user, the way PostgREST does. */
  async function as<T = Record<string, unknown>>(who: Who | null, q: string, params: unknown[] = [], role = 'authenticated'): Promise<T[]> {
    await db.query('begin');
    try {
      const claims = who ? { sub: who.id, role, session_id: who.session, aal: who.aal ?? 'aal1' } : { role };
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      await db.query(`set local role ${who ? role : 'anon'}`);
      const r = await db.query(q, params);
      await db.query('commit');
      return r.rows as T[];
    } catch (e) {
      await db.query('rollback');
      throw e;
    }
  }
  const rpc = async (who: Who | null, fn: string, ...args: unknown[]) => {
    const ph = args.map((_, i) => `$${i + 1}`).join(', ');
    const rows = await as<{ r: unknown }>(who, `select public.${fn}(${ph}) as r`, args);
    return rows[0].r as Record<string, unknown> & { ok?: boolean; error?: string };
  };

  /** A confirmed self-registered (or invited) user with one sign-in session. */
  async function signUp(email: string, meta: Record<string, unknown> = { terms_accepted: true, privacy_accepted: true }, confirmed = true): Promise<Who> {
    const [u] = await sql(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3) returning id`,
      [email, confirmed ? new Date() : null, meta]);
    const [s] = await sql(`insert into auth.sessions (user_id) values ($1) returning id`, [u.id]);
    return { id: u.id, session: s.id };
  }
  async function newSession(who: Who): Promise<Who> {
    const [s] = await sql(`insert into auth.sessions (user_id) values ($1) returning id`, [who.id]);
    return { ...who, session: s.id };
  }
  const profile = async (id: string) => (await sql('select * from profiles where id = $1', [id]))[0];
  const lastAudit = async (action?: string) =>
    (await sql(`select * from audit_logs ${action ? 'where action = $1' : ''} order by id desc limit 1`, action ? [action] : []))[0];

  let superAdmin: Who;
  let adminUser: Who;
  let coach: Who;
  let user: Who;
  let viewer: Who;
  let other: Who;

  /** Invite → Auth user created from the link → password set → active. */
  async function invite(by: Who, email: string, role: string): Promise<Who> {
    const r = await rpc(by, 'admin_create_invitation', email, role, 'First', 'Last');
    expect(r).toMatchObject({ ok: true });
    const who = await signUp(email, {}, true);
    const res = await rpc(who, 'complete_invitation');
    expect(res).toMatchObject({ ok: true });
    return who;
  }

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: PG_URL });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    const u = new URL(PG_URL!);
    u.pathname = `/${dbName}`;
    db = new pg.Client({ connectionString: u.toString() });
    await db.connect();
    await db.query(STUB);
    await db.query(MIGRATION);
    await db.query(MIGRATION); // idempotent: the deploy workflow runs it every time

    // Bootstrap: the deploy workflow invites the first Super Admin.
    const [{ bootstrap_super_admin: needed }] = await sql(`select bootstrap_super_admin('Owner@Example.com')`);
    expect(needed).toBe(true);
    superAdmin = await signUp('owner@example.com', {}, true);
    expect(await profile(superAdmin.id)).toMatchObject({ role_id: 'super_admin', status: 'pending', pending_reason: 'invitation' });
    expect(await rpc(superAdmin, 'complete_invitation')).toMatchObject({ ok: true });
    expect(await profile(superAdmin.id)).toMatchObject({ role_id: 'super_admin', status: 'active' });

    adminUser = await invite(superAdmin, 'admin@example.com', 'admin');
    coach = await invite(adminUser, 'coach@example.com', 'coach');
    user = await invite(adminUser, 'user@example.com', 'user');
    viewer = await invite(adminUser, 'viewer@example.com', 'viewer');
    other = await invite(adminUser, 'other@example.com', 'user');
  }, 60_000);

  afterAll(async () => {
    await db?.end();
    if (admin) {
      await admin.query(`drop database if exists ${dbName} with (force)`);
      await admin.end();
    }
  });

  describe('roles and permissions', () => {
    it('gives each built-in role its permissions', async () => {
      const perms = async (who: Who) => ((await rpc(who, 'me')) as { permissions: string[] }).permissions;
      const sa = await perms(superAdmin);
      expect(sa.length).toBe((await sql('select count(*)::int n from permissions'))[0].n);
      expect(await perms(adminUser)).toEqual(expect.arrayContaining(['users.create', 'users.suspend', 'content.edit', 'system.audit']));
      expect(await perms(adminUser)).not.toContain('system.security');
      expect(await perms(adminUser)).not.toContain('system.roles');
      expect(await perms(coach)).toEqual(expect.arrayContaining(['content.edit', 'media.upload_videos', 'content.publish']));
      expect((await perms(coach)).some((p) => p.startsWith('users.') || p.startsWith('system.'))).toBe(false);
      expect(await perms(user)).toEqual(['content.view', 'personal.use']);
      expect(await perms(viewer)).toEqual(['content.view']);
    });

    it('denies by default: anonymous callers read nothing', async () => {
      for (const table of ['profiles', 'roles', 'role_permissions', 'invitations', 'audit_logs', 'access_settings', 'session_activity', 'user_preferences']) {
        await expect(as(null, `select * from public.${table}`)).rejects.toThrow(/permission denied/);
      }
      await expect(rpc(null, 'admin_user_stats')).rejects.toThrow(/permission denied/);
      // Only the public sign-in settings are open.
      expect(await rpc(null, 'public_access_config')).toMatchObject({ registration_mode: 'invite_only', guest_access: false });
    });

    it('lets users see only their own profile', async () => {
      const rows = await as(user, 'select id from profiles');
      expect(rows.map((r) => r.id)).toEqual([user.id]);
      const all = await as(adminUser, 'select id from profiles');
      expect(all.length).toBe(6);
      expect(await as(coach, 'select id from profiles')).toHaveLength(1);
    });

    it('shows an account only to administrators, and records who was refused', async () => {
      await expect(as(other, 'select * from session_activity')).rejects.toThrow(/permission denied/);
      expect(await rpc(coach, 'admin_get_user', user.id)).toMatchObject({ ok: false });
      expect(await lastAudit()).toMatchObject({ action: 'user.viewed', result: 'denied', actor_id: coach.id });
      expect(await rpc(adminUser, 'admin_get_user', user.id)).toMatchObject({ ok: true, profile: { id: user.id }, role: { id: 'user' } });
    });

    it('lets users edit their names but not their role, status or email', async () => {
      await as(user, `update profiles set first_name = 'Ann' where id = $1`, [user.id]);
      expect((await profile(user.id)).first_name).toBe('Ann');
      await expect(as(user, `update profiles set role_id = 'super_admin' where id = $1`, [user.id])).rejects.toThrow(/permission denied/);
      await expect(as(user, `update profiles set status = 'active' where id = $1`, [user.id])).rejects.toThrow(/permission denied/);
      await expect(as(user, `update profiles set email = 'x@y.z' where id = $1`, [user.id])).rejects.toThrow(/permission denied/);
      // Another user's row is invisible to the update.
      await as(user, `update profiles set first_name = 'Hacked' where id = $1`, [other.id]);
      expect((await profile(other.id)).first_name).not.toBe('Hacked');
      // Can't write role tables directly.
      await expect(as(adminUser, `insert into role_permissions values ('admin', 'system.roles')`)).rejects.toThrow(/permission denied/);
    });
  });

  describe('privilege escalation', () => {
    it('stops a standard user calling admin functions, and records the attempt', async () => {
      const r = await rpc(user, 'admin_change_role', user.id, 'super_admin');
      expect(r).toMatchObject({ ok: false });
      expect(await lastAudit()).toMatchObject({ action: 'user.role_changed', result: 'denied', actor_id: user.id });
      expect((await profile(user.id)).role_id).toBe('user');
      expect(await rpc(user, 'admin_set_status', other.id, 'suspended', null, null)).toMatchObject({ ok: false });
      expect(await rpc(viewer, 'admin_create_invitation', 'x@example.com', 'viewer', '', '')).toMatchObject({ ok: false });
    });

    it('stops administrators changing their own role or giving roles at or above their own', async () => {
      expect(await rpc(adminUser, 'admin_change_role', adminUser.id, 'super_admin')).toMatchObject({ ok: false, error: expect.stringMatching(/own account/) });
      expect(await rpc(adminUser, 'admin_change_role', user.id, 'admin')).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_change_role', user.id, 'super_admin')).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_create_invitation', 'boss@example.com', 'super_admin', '', '')).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_change_role', user.id, 'coach')).toMatchObject({ ok: true });
      expect(await lastAudit('user.role_changed')).toMatchObject({ result: 'success', old_value: { role: 'user' }, new_value: { role: 'coach' } });
      expect(await rpc(adminUser, 'admin_change_role', user.id, 'user')).toMatchObject({ ok: true });
    });

    it('stops administrators touching Super Admin accounts', async () => {
      expect(await rpc(adminUser, 'admin_set_status', superAdmin.id, 'suspended', null, null)).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_change_role', superAdmin.id, 'user')).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_check', 'delete', superAdmin.id)).toMatchObject({ ok: false });
      expect(await rpc(adminUser, 'admin_revoke_sessions', superAdmin.id)).toMatchObject({ ok: false });
      expect((await profile(superAdmin.id)).status).toBe('active');
    });

    it('refuses roles with permissions the administrator lacks, even at a lower rank', async () => {
      expect(await rpc(superAdmin, 'admin_save_role', 'auditor', 'Auditor', 'Reads logs', 30, ['system.audit', 'system.security'])).toMatchObject({ ok: true });
      expect(await rpc(adminUser, 'admin_change_role', user.id, 'auditor')).toMatchObject({ ok: false, error: expect.stringMatching(/permissions you don't have/) });
      expect(await rpc(superAdmin, 'admin_delete_role', 'auditor')).toMatchObject({ ok: true });
    });

    it('protects Super Admin permissions and the role catalogue', async () => {
      expect(await rpc(superAdmin, 'admin_save_role', 'super_admin', 'X', '', 99, [])).toMatchObject({ ok: false });
      await expect(sql(`delete from role_permissions where role_id = 'super_admin'`)).rejects.toThrow(/can't be changed/);
      expect(await rpc(adminUser, 'admin_save_role', 'admin', 'Administrator', '', 80, ['system.roles'])).toMatchObject({ ok: false });
      expect(await rpc(superAdmin, 'admin_delete_role', 'admin')).toMatchObject({ ok: false });
    });

    it('never gives an administrative role through self-registration', async () => {
      await sql(`update access_settings set registration_mode = 'open', default_role_id = 'admin'`);
      const r = await signUp('sneaky@example.com', { terms_accepted: true, privacy_accepted: true, role: 'super_admin', role_id: 'super_admin' });
      expect(await profile(r.id)).toMatchObject({ role_id: 'user', status: 'active' });
      await sql(`update access_settings set registration_mode = 'invite_only', default_role_id = 'user'`);
      expect(await rpc(superAdmin, 'admin_update_settings', { default_role_id: 'admin' })).toMatchObject({ ok: false });
    });
  });

  describe('last Super Admin', () => {
    it('can\'t be demoted, suspended or deleted, by functions or directly', async () => {
      const other1 = await newSession(superAdmin);
      expect(await rpc(other1, 'admin_change_role', superAdmin.id, 'user')).toMatchObject({ ok: false }); // own account
      await expect(sql(`update profiles set role_id = 'admin' where id = $1`, [superAdmin.id])).rejects.toThrow(/last active Super Admin/);
      await expect(sql(`update profiles set status = 'suspended' where id = $1`, [superAdmin.id])).rejects.toThrow(/last active Super Admin/);
      await expect(sql(`delete from auth.users where id = $1`, [superAdmin.id])).rejects.toThrow(/last active Super Admin/);
    });

    it('can be demoted once another Super Admin exists', async () => {
      const second = await invite(superAdmin, 'second@example.com', 'super_admin');
      expect(await rpc(second, 'admin_change_role', superAdmin.id, 'admin')).toMatchObject({ ok: true });
      expect(await rpc(second, 'admin_change_role', superAdmin.id, 'super_admin')).toMatchObject({ ok: true });
      expect(await rpc(superAdmin, 'admin_check', 'delete', second.id)).toMatchObject({ ok: true });
      await sql('delete from auth.users where id = $1', [second.id]);
      expect(await lastAudit('user.deleted')).toMatchObject({ target_label: 's***@example.com' });
    });
  });

  describe('account status and sessions', () => {
    it('blocks a suspended account at once and lets it back in after reactivation', async () => {
      const victim = await invite(adminUser, 'suspend-me@example.com', 'user');
      const phone = await newSession(victim);
      expect(await rpc(victim, 'has_perm', 'personal.use')).toBe(true);
      expect(await rpc(adminUser, 'admin_set_status', victim.id, 'suspended', 'Testing', null)).toMatchObject({ ok: true });
      expect(await rpc(victim, 'has_perm', 'personal.use')).toBe(false);
      expect(await rpc(phone, 'has_perm', 'personal.use')).toBe(false);
      expect((await sql('select count(*)::int n from auth.sessions where user_id = $1', [victim.id]))[0].n).toBe(0);
      // Sign-in refused by the token hook.
      const [{ access_token_hook: hook }] = await sql(`select access_token_hook($1)`, [{ user_id: victim.id, claims: { sub: victim.id } }]);
      expect(hook.error).toMatchObject({ http_code: 403 });
      expect(await lastAudit('user.suspended')).toMatchObject({ old_value: { status: 'active' }, new_value: { status: 'suspended' }, detail: 'Testing' });

      expect(await rpc(adminUser, 'admin_set_status', victim.id, 'active', null, null)).toMatchObject({ ok: true });
      const back = await newSession(victim);
      expect(await rpc(back, 'has_perm', 'personal.use')).toBe(true);
      const [{ access_token_hook: ok }] = await sql(`select access_token_hook($1)`, [{ user_id: victim.id, claims: { sub: victim.id, session_id: back.session } }]);
      expect(ok.claims.user_role).toBe('user');
    });

    it('ends a timed suspension in the daily job', async () => {
      await rpc(adminUser, 'admin_set_status', other.id, 'suspended', 'Short break', new Date(Date.now() - 1000).toISOString());
      await sql('select access_maintenance()');
      expect((await profile(other.id)).status).toBe('active');
      other = await newSession(other); // the suspension signed it out everywhere
    });

    it('revokes sessions: an admin signs a user out everywhere; a user signs out other devices', async () => {
      const a = await newSession(other);
      const b = await newSession(other);
      expect(await rpc(other, 'revoke_my_sessions', null)).toMatchObject({ ok: true });
      expect(await rpc(a, 'has_perm', 'content.view')).toBe(false);
      expect(await rpc(other, 'has_perm', 'content.view')).toBe(true);
      expect(await rpc(adminUser, 'admin_revoke_sessions', other.id)).toMatchObject({ ok: true });
      expect(await rpc(other, 'has_perm', 'content.view')).toBe(false);
      expect(await rpc(b, 'has_perm', 'content.view')).toBe(false);
      other = await newSession(other);
    });

    it('expires sessions after the session limit and the idle timeout', async () => {
      const s = await newSession(user);
      await sql(`update auth.sessions set created_at = now() - interval '2 hours' where id = $1`, [s.session]);
      await sql(`update access_settings set session_max_hours = 1`);
      expect(await rpc(s, 'has_perm', 'content.view')).toBe(false);
      const [{ access_token_hook: h }] = await sql(`select access_token_hook($1)`, [{ user_id: user.id, claims: { sub: user.id, session_id: s.session } }]);
      expect(h.error).toMatchObject({ http_code: 401 });
      await sql(`update access_settings set session_max_hours = 720, idle_timeout_minutes = 30`);
      expect(await rpc(s, 'has_perm', 'content.view')).toBe(false); // idle for 2 h
      const fresh = await newSession(user);
      expect(await rpc(fresh, 'touch_activity', 'test')).toBe(true);
      expect(await rpc(fresh, 'has_perm', 'content.view')).toBe(true);
      await sql(`update access_settings set idle_timeout_minutes = 0`);
    });

    it('locks an address after repeated failed sign-ins', async () => {
      for (let i = 0; i < 4; i++) expect((await sql(`select login_record('other@example.com', false, 'bad password') n`))[0].n).toBe(0);
      expect((await sql(`select login_record('OTHER@example.com', false, 'bad password') n`))[0].n).toBe(900);
      expect((await sql(`select login_guard('other@example.com') n`))[0].n).toBeGreaterThan(800);
      const [{ access_token_hook: h }] = await sql(`select access_token_hook($1)`, [{ user_id: other.id, claims: { sub: other.id } }]);
      expect(h.error).toMatchObject({ http_code: 429 });
      expect(await lastAudit('login.locked')).toMatchObject({ result: 'failure', target_id: other.id });
      // An administrator can lift it by reactivating; a successful sign-in resets the count.
      await sql(`update profiles set locked_until = null where id = $1`, [other.id]);
      expect((await sql(`select login_record('other@example.com', true) n`))[0].n).toBe(0);
      expect((await profile(other.id)).last_login_at).not.toBeNull();
      // Unknown addresses are logged but reveal nothing.
      expect((await sql(`select login_record('nobody@example.com', false) n`))[0].n).toBe(0);
      // The bookkeeping functions are not callable by users.
      await expect(rpc(user, 'login_record', 'other@example.com', true)).rejects.toThrow(/permission denied/);
    });

    it('requires a second factor where the settings say so', async () => {
      expect(await rpc(superAdmin, 'admin_update_settings', { mfa_required_roles: ['coach'] })).toMatchObject({ ok: true });
      expect(await rpc(coach, 'has_perm', 'content.edit')).toBe(false);
      expect(await rpc({ ...coach, aal: 'aal2' }, 'has_perm', 'content.edit')).toBe(true);
      expect(await rpc(superAdmin, 'admin_update_settings', { mfa_required_roles: [] })).toMatchObject({ ok: true });
      // A user who enrolled a factor must use it.
      await sql(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [viewer.id]);
      expect(await rpc(viewer, 'has_perm', 'content.view')).toBe(false);
      expect(await rpc({ ...viewer, aal: 'aal2' }, 'has_perm', 'content.view')).toBe(true);
      await sql(`delete from auth.mfa_factors where user_id = $1`, [viewer.id]);
    });
  });

  describe('registration modes', () => {
    const hook = async (email: string, meta: Record<string, unknown> = { terms_accepted: 'true', privacy_accepted: 'true' }) =>
      (await sql(`select before_user_created_hook($1) h`, [{ user: { email, user_metadata: meta } }]))[0].h;

    it('invitation only: refuses strangers, lets invited addresses in', async () => {
      expect((await hook('stranger@example.com')).error).toMatchObject({ http_code: 403 });
      expect(await rpc(adminUser, 'admin_create_invitation', 'Invited@Example.com', 'user', '', '')).toMatchObject({ ok: true });
      expect(await hook('invited@example.com')).toEqual({});
    });

    it('open: needs terms and privacy acceptance, then email verification', async () => {
      expect(await rpc(adminUser, 'admin_update_settings', { registration_mode: 'open' })).toMatchObject({ ok: false }); // Super Admin only
      expect(await rpc(superAdmin, 'admin_update_settings', { registration_mode: 'open' })).toMatchObject({ ok: true });
      expect((await hook('new@example.com', {})).error).toMatchObject({ http_code: 400 });
      expect(await hook('new@example.com')).toEqual({});
      const n = await signUp('new@example.com', { terms_accepted: true, privacy_accepted: true }, false);
      expect(await profile(n.id)).toMatchObject({ status: 'pending', pending_reason: 'verification', role_id: 'user' });
      expect(await rpc(n, 'has_perm', 'content.view')).toBe(false);
      await sql('update auth.users set email_confirmed_at = now() where id = $1', [n.id]);
      expect(await profile(n.id)).toMatchObject({ status: 'active', email_verified: true });
      expect((await profile(n.id)).terms_accepted_at).not.toBeNull();
    });

    it('approval: verified accounts wait for an administrator', async () => {
      expect(await rpc(superAdmin, 'admin_update_settings', { registration_mode: 'approval' })).toMatchObject({ ok: true });
      const n = await signUp('wait@example.com', { terms_accepted: true, privacy_accepted: true }, false);
      await sql('update auth.users set email_confirmed_at = now() where id = $1', [n.id]);
      expect(await profile(n.id)).toMatchObject({ status: 'pending', pending_reason: 'approval' });
      expect(await rpc(n, 'has_perm', 'content.view')).toBe(false);
      expect(await rpc(adminUser, 'admin_set_status', n.id, 'active', null, null)).toMatchObject({ ok: true });
      expect(await profile(n.id)).toMatchObject({ status: 'active', approved_by: adminUser.id });
      expect(await lastAudit('user.approved')).toMatchObject({ target_id: n.id });
      await rpc(superAdmin, 'admin_update_settings', { registration_mode: 'invite_only' });
    });

    it('invitations: one open per address, resend, revoke', async () => {
      expect(await rpc(adminUser, 'admin_create_invitation', 'invited@example.com', 'user', '', '')).toMatchObject({ ok: false, error: expect.stringMatching(/open invitation/) });
      expect(await rpc(adminUser, 'admin_create_invitation', 'user@example.com', 'user', '', '')).toMatchObject({ ok: false, error: expect.stringMatching(/already an account/) });
      const [inv] = await sql(`select id from invitations where email = 'invited@example.com'`);
      expect(await rpc(adminUser, 'admin_invitation_action', inv.id, 'resend')).toMatchObject({ ok: true });
      expect((await sql('select send_count from invitations where id = $1', [inv.id]))[0].send_count).toBe(2);
      expect(await rpc(adminUser, 'admin_invitation_action', inv.id, 'revoke')).toMatchObject({ ok: true });
      expect((await hook('invited@example.com')).error).toMatchObject({ http_code: 403 });
      expect(await rpc(coach, 'admin_invitation_action', inv.id, 'resend')).toMatchObject({ ok: false });
    });
  });

  describe('audit log', () => {
    it('is append-only, even for the service role', async () => {
      await expect(sql('update audit_logs set action = $1', ['x'])).rejects.toThrow(/append-only/);
      await expect(sql('delete from audit_logs')).rejects.toThrow(/append-only/);
      await expect(sql('truncate audit_logs')).rejects.toThrow(/append-only/);
      await expect(as(superAdmin, 'delete from audit_logs', [], 'service_role')).rejects.toThrow(/permission denied|append-only/);
      await expect(as(superAdmin, 'insert into audit_logs (action) values ($1)', ['fake'])).rejects.toThrow(/permission denied/);
    });

    it('is readable with system.audit only', async () => {
      expect((await as(adminUser, 'select count(*)::int n from audit_logs'))[0].n).toBeGreaterThan(10);
      expect((await as(coach, 'select count(*)::int n from audit_logs'))[0].n).toBe(0);
      expect((await as(user, 'select count(*)::int n from audit_logs'))[0].n).toBe(0);
    });

    it('never stores secrets', async () => {
      const rows = await sql('select * from audit_logs');
      expect(JSON.stringify(rows)).not.toMatch(/password"\s*:|token"\s*:|secret/i);
    });
  });

  describe('self-service', () => {
    it('exports my data and records privacy requests', async () => {
      const data = await rpc(user, 'export_my_data');
      expect(data).toMatchObject({ profile: { id: user.id, email: 'user@example.com' } });
      expect(JSON.stringify(data)).not.toMatch(/failed_logins|locked_until/);
      expect(await rpc(user, 'request_privacy', 'delete', 'Please remove me')).toMatchObject({ ok: true });
      expect((await rpc(adminUser, 'admin_user_stats') as { deletion_requests: number }).deletion_requests).toBe(1);
      const [req] = await as(user, `select id from privacy_requests where kind = 'delete'`);
      expect(await rpc(user, 'cancel_privacy_request', req.id)).toMatchObject({ ok: true });
    });

    it('reports dashboard counts to administrators only', async () => {
      const stats = await rpc(adminUser, 'admin_user_stats') as Record<string, number>;
      expect(stats.total).toBeGreaterThanOrEqual(8);
      expect(stats.active).toBeGreaterThanOrEqual(6);
      expect(await rpc(coach, 'admin_user_stats')).toBeNull();
    });

    it('lists my sessions and keeps preferences private', async () => {
      const mine = await as(user, 'select * from my_sessions()');
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((s) => typeof s.current === 'boolean')).toBe(true);
      await as(user, `update user_preferences set language = 'pl' where user_id = $1`, [user.id]);
      expect(await as(other, 'select * from user_preferences')).toHaveLength(1);
      await as(other, `update user_preferences set language = 'pl' where user_id = $1`, [user.id]);
      expect((await sql('select count(*)::int n from user_preferences where language = $1', ['pl']))[0].n).toBe(1);
    });
  });

  it('applies custom roles at once, without a new account', async () => {
    expect(await rpc(superAdmin, 'admin_save_role', 'trainer', 'Trainer', 'Content + reports', 40,
      ['content.view', 'personal.use', 'reports.user_analytics', 'users.view'])).toMatchObject({ ok: true });
    expect(await rpc(adminUser, 'admin_change_role', other.id, 'trainer')).toMatchObject({ ok: true });
    expect(await rpc(other, 'has_perm', 'reports.user_analytics')).toBe(true);
    expect(await rpc(superAdmin, 'admin_save_role', 'trainer', 'Trainer', '', 40, ['content.view'])).toMatchObject({ ok: true });
    expect(await rpc(other, 'has_perm', 'reports.user_analytics')).toBe(false);
    expect(await rpc(superAdmin, 'admin_delete_role', 'trainer')).toMatchObject({ ok: false, error: expect.stringMatching(/Move its users/) });
    expect(await lastAudit('role.changed')).toMatchObject({ result: 'success' });
  });

  it('takes permissions of a module, and keeps later changes when the migration runs again', async () => {
    const add = () => sql(`select public.add_permission('notes.share', 'Notes', 'Share notes', 100, array['admin', 'coach', 'user'])`);
    await add();
    expect(await rpc(user, 'has_perm', 'notes.share')).toBe(true);
    expect(await rpc(superAdmin, 'has_perm', 'notes.share')).toBe(true);
    expect(await rpc(viewer, 'has_perm', 'notes.share')).toBe(false);
    expect(await rpc(superAdmin, 'admin_save_role', 'user', 'Standard user', '', 20, ['content.view', 'personal.use'])).toMatchObject({ ok: true });
    await add();
    expect(await rpc(user, 'has_perm', 'notes.share')).toBe(false);
    await expect(as(superAdmin, `select public.add_permission('x.y', 'X', 'X', 1, array['viewer'])`)).rejects.toThrow(/permission denied/);
  });
});
