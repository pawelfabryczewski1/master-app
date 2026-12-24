// Who is using the app and what they may do. One small store for the whole app.
// Without accounts in this build, everything works as before ("local" mode).
// With accounts, the permissions come from the server (`me()`), are cached for offline use, and are refreshed on start, on sign-in and when the app comes back to the foreground.
import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { accessCall, accountsEnabled, getClient, initialLink, rpc, type LinkFlow } from './client';
import { localPermissions, type AccountStatus, type Permission, type Role } from './permissions';
import { config } from '../config';
import { t } from '../i18n';
import { local } from '../storage';

export interface Profile {
  id: string; email: string; first_name: string; last_name: string; display_name: string; avatar: string | null;
  role_id: string; status: AccountStatus; pending_reason: 'invitation' | 'verification' | 'approval' | null;
  status_reason: string | null; email_verified: boolean; created_at: string; last_login_at: string | null; last_activity_at: string | null;
  terms_accepted_at: string | null; privacy_accepted_at: string | null; suspended_until: string | null;
}
export interface Preferences { language: 'en' | 'pl'; notifications: { product: boolean; security: boolean; reminders: boolean }; app: Record<string, unknown> }
export interface Me {
  profile: Profile; role: Role; permissions: Permission[]; session_ok: boolean; mfa_ok: boolean; mfa_required: boolean;
  idle_timeout_minutes: number; preferences: Preferences | null;
}
export interface PublicConfig { registration_mode: 'open' | 'approval' | 'invite_only'; guest_access: boolean; password_min_length: number; password_rule: import('./permissions').PasswordRule; email_verification: boolean }

export type Gate = 'local' | 'loading' | 'signedOut' | 'guest' | 'setPassword' | 'mfa' | 'mfaEnroll' | 'pending' | 'blocked' | 'ready';

interface AccessState {
  gate: Gate;
  me: Me | null;
  perms: Set<Permission>;
  flow: LinkFlow;
  linkError?: string;
  offline: boolean;
  config: PublicConfig | null;
}

const CACHE = 'access-cache';
const CONFIG_CACHE = 'access-config';
const GUEST = 'guest';

export const useAccess = create<AccessState>(() => ({
  gate: accountsEnabled() ? 'loading' : 'local',
  me: null,
  perms: accountsEnabled() ? new Set() : localPermissions(),
  flow: initialLink.flow,
  linkError: initialLink.error,
  offline: false,
  config: local.json<PublicConfig>(CONFIG_CACHE),
}));

/** Decides which screen to show for a signed-in user. */
export function gateFor(me: Me | null, flow: LinkFlow, aal?: { current: string | null; next: string | null }): Gate {
  if (!me) return 'signedOut';
  const p = me.profile;
  if (p.status === 'suspended' || p.status === 'inactive') return 'blocked';
  if (flow === 'recovery') return 'setPassword';
  if (p.status === 'pending') return p.pending_reason === 'invitation' ? 'setPassword' : 'pending';
  if (!me.mfa_ok) {
    if (aal && aal.next === 'aal2' && aal.current !== 'aal2') return 'mfa';
    return me.mfa_required ? 'mfaEnroll' : 'mfa';
  }
  if (!me.session_ok) return 'signedOut';
  return 'ready';
}

/** The permission check used everywhere in the UI. */
export const can = (p: Permission) => useAccess.getState().perms.has(p);
export function useCan(p: Permission | Permission[]): boolean {
  const perms = useAccess((s) => s.perms);
  return Array.isArray(p) ? p.some((x) => perms.has(x)) : perms.has(p);
}
export const usePermissions = () => useAccess((s) => s.perms);

function apply(me: Me | null, gate: Gate) {
  useAccess.setState({ me, gate, perms: new Set(gate === 'ready' ? me?.permissions ?? [] : []), offline: false });
  if (me && gate === 'ready') local.set(CACHE, JSON.stringify(me));
}

/** Reloads the user from the server. Offline, keeps the cached permissions so the app still works. */
export async function refreshMe(): Promise<void> {
  if (!accountsEnabled()) return;
  const c = await getClient();
  const { data } = await c.auth.getSession();
  if (!data.session) return signedOut();
  const { data: me, error } = await c.rpc('me');
  if (error) {
    const cached = local.json<Me>(CACHE);
    if (cached && cached.profile.id === data.session.user.id && /fetch|network|Failed/i.test(error.message)) {
      useAccess.setState({ me: cached, gate: 'ready', perms: new Set(cached.permissions), offline: true });
      return;
    }
    // A refused or expired session: sign out cleanly.
    await c.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return signedOut();
  }
  const { data: aal } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  apply(me as Me | null, gateFor(me as Me | null, useAccess.getState().flow, aal ? { current: aal.currentLevel, next: aal.nextLevel } : undefined));
}

function signedOut() {
  local.remove(CACHE);
  const guest = useAccess.getState().config?.guest_access && local.get(GUEST) === '1';
  useAccess.setState({ me: null, gate: guest ? 'guest' : 'signedOut', perms: guest ? localPermissions() : new Set(), offline: false });
}

export async function loadPublicConfig(): Promise<PublicConfig | null> {
  const c = await getClient();
  const { data } = await c.rpc('public_access_config');
  if (data) {
    local.set(CONFIG_CACHE, JSON.stringify(data));
    useAccess.setState({ config: data as PublicConfig });
  }
  return (data as PublicConfig) ?? useAccess.getState().config;
}

/** Sign in with email and password through the access function (lockout + audit). */
export async function signIn(email: string, password: string): Promise<{ error?: string; code?: string }> {
  const r = await accessCall<{ session?: { access_token: string; refresh_token: string } }>({ action: 'login', email, password });
  if (!r.session) return { error: r.error ?? t.access.signInFailed, code: r.code };
  const c = await getClient();
  const { error } = await c.auth.setSession(r.session);
  if (error) return { error: t.access.signInFailed };
  local.remove(GUEST);
  await refreshMe();
  return {};
}

export async function signOut(scope: 'local' | 'others' | 'global' = 'local') {
  if (!accountsEnabled()) return;
  const c = await getClient();
  await c.auth.signOut({ scope }).catch(() => undefined);
  if (scope !== 'others') signedOut();
}

export function continueAsGuest() {
  local.set(GUEST, '1');
  useAccess.setState({ gate: 'guest', perms: localPermissions(), me: null });
}
export function leaveGuest() {
  local.remove(GUEST);
  useAccess.setState({ gate: 'signedOut', perms: new Set() });
}

export function clearFlow() { useAccess.setState({ flow: null, linkError: undefined }); }

/** Last activity for the admin dashboard and the idle timeout; at most every 2 minutes. */
let lastTouch = 0;
export function touchActivity(force = false) {
  const s = useAccess.getState();
  if (s.gate !== 'ready' || s.offline) return;
  const every = Math.min(120_000, Math.max(30_000, (s.me?.idle_timeout_minutes ?? 0) * 15_000 || 120_000));
  if (!force && Date.now() - lastTouch < every) return;
  lastTouch = Date.now();
  void rpc<boolean | { ok: false }>('touch_activity', { p_user_agent: navigator.userAgent.slice(0, 300) }).then((ok) => { if (ok !== true) void refreshMe(); });
}

/** Starts the account layer once, at app start. */
export async function startAccess(): Promise<void> {
  if (!accountsEnabled()) return;
  const cached = local.json<Me>(CACHE);
  if (cached && !initialLink.flow) useAccess.setState({ me: cached, gate: 'ready', perms: new Set(cached.permissions) });
  const c = await getClient();
  c.auth.onAuthStateChange((event, session: Session | null) => {
    if (event === 'PASSWORD_RECOVERY') useAccess.setState({ flow: 'recovery' });
    if (event === 'SIGNED_OUT') signedOut();
    if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'MFA_CHALLENGE_VERIFIED') {
      // Supabase asks not to await other calls inside this callback.
      if (session) setTimeout(() => void refreshMe(), 0);
    }
  });
  void loadPublicConfig().catch(() => undefined);
  await refreshMe();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { void refreshMe(); touchActivity(true); }
  });
  for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => touchActivity(), { passive: true });
  touchActivity(true);
}

export const useAccessGate = () => useAccess((s) => s.gate);

/** A role's name, with the app's own names for the built-in roles. */
export const roleName = (role: { id: string; name: string }) => (config().roleNames as Record<string, string> | undefined)?.[role.id] ?? role.name;
