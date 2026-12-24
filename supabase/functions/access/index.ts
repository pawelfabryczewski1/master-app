// User Access Management: sign-in with lockout, and the administrator actions that need the
// Supabase Auth admin API (send invitations, ban while suspended, delete, password reset).
//
// Authorisation is not decided here: every administrator action first calls a database function
// as the signed-in caller (their JWT), which checks permissions, refuses escalation and writes the
// audit log. Only when that says ok does this function use the service role for the Auth side.
//
//   POST { action: 'login', email, password }        → { session } | { error, code, retryAfter? }
//   POST { action: 'check_password', password }      → { ok }             (signed in)
//   POST { action: 'invite' | 'resend' | 'revoke_invite' | 'set_status' | 'delete' | 'reset_password' | 'revoke_sessions', ... }
// Secrets: APP_URL (where email links land). SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are built in.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { admin, cors, json } from '../_shared/http.ts';
import { banDuration, classifyLoginError, parseAccessAction } from '../_shared/access.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/?$/, '/');

const anonClient = (req: Request) => createClient(URL_, ANON, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  // Lets Auth's own per-address rate limits see the user's address, not this function's.
  global: { headers: forwarded(req) },
});
const asCaller = (jwt: string) => createClient(URL_, ANON, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: { Authorization: `Bearer ${jwt}` } },
});
function forwarded(req: Request): Record<string, string> {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  return ip ? { 'X-Forwarded-For': ip } : {};
}
function callerJwt(req: Request): string | null {
  const m = /^Bearer\s+([A-Za-z0-9_\-.]{20,4096})$/.exec(req.headers.get('Authorization') ?? '');
  // The anon key and the new publishable keys (sb_publishable_...) are not a signed-in caller.
  return m && m[1] !== ANON && !m[1].startsWith('sb_') ? m[1] : null;
}

type Rpc = { ok?: boolean; error?: string; [k: string]: unknown };
async function rpc(c: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<Rpc> {
  const { data, error } = await c.rpc(fn, args);
  if (error) return { ok: false, error: 'Not allowed.' };
  return (data ?? { ok: false, error: 'Not allowed.' }) as Rpc;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'method not allowed' }, 405);
  if (Number(req.headers.get('Content-Length') ?? 0) > 20_000) return json(req, { error: 'too large' }, 413);
  let body: unknown;
  try { body = await req.json(); } catch { return json(req, { error: 'bad json' }, 400); }
  const a = parseAccessAction(body);
  if (typeof a === 'string') return json(req, { error: a, code: 'bad_request' }, 400);
  const svc = admin();

  if (a.action === 'login') {
    const { data: wait } = await svc.rpc('login_guard', { p_email: a.email });
    if (typeof wait === 'number' && wait > 0) {
      await svc.rpc('login_record', { p_email: a.email, p_success: false, p_detail: 'locked' });
      return json(req, { error: 'Too many failed sign-ins. Try again later.', code: 'locked', retryAfter: wait }, 429);
    }
    const { data, error } = await anonClient(req).auth.signInWithPassword({ email: a.email, password: a.password });
    if (error || !data.session) {
      const c = classifyLoginError(error?.status, error?.message);
      if (c.countsAsFailure) {
        const { data: locked } = await svc.rpc('login_record', { p_email: a.email, p_success: false, p_detail: c.code });
        if (typeof locked === 'number' && locked > 0) return json(req, { error: 'Too many failed sign-ins. Try again later.', code: 'locked', retryAfter: locked }, 429);
      } else if (c.code === 'blocked') {
        await svc.rpc('login_record', { p_email: a.email, p_success: false, p_detail: c.code });
      }
      return json(req, { error: c.message, code: c.code }, c.code === 'invalid' ? 401 : c.code === 'server' ? 503 : 403);
    }
    await svc.rpc('login_record', { p_email: a.email, p_success: true });
    const s = data.session;
    return json(req, { session: { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at } });
  }

  // Everything below needs a signed-in caller.
  const jwt = callerJwt(req);
  if (!jwt) return json(req, { error: 'Sign in first.', code: 'auth' }, 401);
  const me = asCaller(jwt);

  if (a.action === 'check_password') {
    const { data: u, error } = await svc.auth.getUser(jwt);
    if (error || !u.user?.email) return json(req, { error: 'Sign in first.', code: 'auth' }, 401);
    const { data, error: e2 } = await anonClient(req).auth.signInWithPassword({ email: u.user.email, password: a.password });
    if (e2 || !data.session) {
      const c = classifyLoginError(e2?.status, e2?.message);
      if (c.countsAsFailure) await svc.rpc('login_record', { p_email: u.user.email, p_success: false, p_detail: 'password check' });
      return json(req, { ok: false, error: c.code === 'invalid' ? 'That password is not right.' : c.message }, 403);
    }
    await svc.auth.admin.signOut(data.session.access_token, 'local'); // throw the check's session away
    return json(req, { ok: true });
  }

  const redirectTo = APP_URL || undefined;
  switch (a.action) {
    case 'invite': {
      const r = await rpc(me, 'admin_create_invitation', { p_email: a.email, p_role: a.role, p_first: a.first_name, p_last: a.last_name });
      if (!r.ok) return json(req, r, 403);
      const { error } = await svc.auth.admin.inviteUserByEmail(a.email, { redirectTo, data: { first_name: a.first_name, last_name: a.last_name } });
      if (error) {
        await svc.rpc('invitation_failed', { p_id: r.id, p_error: error.message });
        return json(req, { ok: false, error: `The invitation email could not be sent (${error.message}).` }, 502);
      }
      return json(req, { ok: true, id: r.id });
    }
    case 'resend': {
      const r = await rpc(me, 'admin_invitation_action', { p_id: a.id, p_action: 'resend' });
      if (!r.ok) return json(req, r, 403);
      // A pending Auth user is re-invited; a removed one is invited afresh.
      const { error } = await svc.auth.admin.inviteUserByEmail(r.email as string, { redirectTo });
      if (error) {
        await svc.rpc('invitation_failed', { p_id: a.id, p_error: error.message });
        return json(req, { ok: false, error: `The invitation email could not be sent (${error.message}).` }, 502);
      }
      return json(req, { ok: true });
    }
    case 'revoke_invite': {
      const r = await rpc(me, 'admin_invitation_action', { p_id: a.id, p_action: 'revoke' });
      if (!r.ok) return json(req, r, 403);
      if (r.remove_user && r.user_id) await svc.auth.admin.deleteUser(r.user_id as string);
      return json(req, { ok: true });
    }
    case 'set_status': {
      const r = await rpc(me, 'admin_set_status', { p_id: a.id, p_status: a.status, p_reason: a.reason ?? null, p_until: a.until ?? null });
      if (!r.ok) return json(req, r, 403);
      // Auth refuses sign-in while banned; the database already signed the user out everywhere.
      const { error } = await svc.auth.admin.updateUserById(a.id, { ban_duration: banDuration(a.status, a.until) });
      return json(req, { ok: true, warning: error ? 'Status saved; the sign-in block could not be updated.' : undefined });
    }
    case 'revoke_sessions': {
      const r = await rpc(me, 'admin_revoke_sessions', { p_id: a.id });
      return json(req, r, r.ok ? 200 : 403);
    }
    case 'delete': {
      const r = await rpc(me, 'admin_check', { p_action: 'delete', p_id: a.id });
      if (!r.ok) return json(req, r, 403);
      const { error } = await svc.auth.admin.deleteUser(a.id);
      if (error) return json(req, { ok: false, error: `The account could not be deleted (${error.message}).` }, 502);
      return json(req, { ok: true });
    }
    case 'reset_password': {
      const r = await rpc(me, 'admin_check', { p_action: 'reset_password', p_id: a.id });
      if (!r.ok) return json(req, r, 403);
      const { error } = await anonClient(req).auth.resetPasswordForEmail(r.email as string, { redirectTo });
      if (error) return json(req, { ok: false, error: `The reset email could not be sent (${error.message}).` }, 502);
      return json(req, { ok: true });
    }
  }
});
