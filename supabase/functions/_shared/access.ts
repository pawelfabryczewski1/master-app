// User Access Management rules shared by the app and the `access` Edge Function.
// Plain TypeScript with no imports, so both Vite and Deno can load it and Vitest can test it.

/** Permission keys of the base, as seeded by supabase/migrations/20261224000000_access.sql. */
export const PERMISSIONS = [
  'users.view', 'users.create', 'users.edit', 'users.delete', 'users.change_role', 'users.suspend',
  'content.view', 'content.create', 'content.edit', 'content.publish', 'content.delete',
  'media.upload_images', 'media.upload_videos', 'media.replace', 'media.delete',
  'personal.use',
  'reports.user_analytics', 'reports.export',
  'system.settings', 'system.security', 'system.roles', 'system.permissions', 'system.audit',
] as const;
export type CorePermission = (typeof PERMISSIONS)[number];
/** A permission of the base, or one that a module brings (such as 'notes.share'). */
export type Permission = CorePermission | (string & {});

export const SYSTEM_ROLES = ['super_admin', 'admin', 'coach', 'user', 'viewer'] as const;
export type AccountStatus = 'pending' | 'active' | 'suspended' | 'inactive';

/** The password rules Supabase Auth enforces (set at deploy, see docs/SETUP-accounts.md). */
export type PasswordRule = 'none' | 'letters_digits' | 'lower_upper_digits' | 'lower_upper_digits_symbols';

export function passwordProblems(pw: string, min = 10, rule: PasswordRule = 'lower_upper_digits'): string[] {
  const out: string[] = [];
  if (pw.length < min) out.push(`at least ${min} characters`);
  if (pw.length > 72) out.push('at most 72 characters');
  const lower = /[a-z]/.test(pw), upper = /[A-Z]/.test(pw), digit = /\d/.test(pw), symbol = /[^A-Za-z0-9]/.test(pw);
  if (rule === 'letters_digits' && !(lower || upper)) out.push('a letter');
  if (rule === 'letters_digits' && !digit) out.push('a digit');
  if (rule === 'lower_upper_digits' || rule === 'lower_upper_digits_symbols') {
    if (!lower) out.push('a lower-case letter');
    if (!upper) out.push('an upper-case letter');
    if (!digit) out.push('a digit');
  }
  if (rule === 'lower_upper_digits_symbols' && !symbol) out.push('a symbol');
  return out;
}

/** Supabase Auth's setting value for a rule. */
export const AUTH_PASSWORD_CHARS: Record<PasswordRule, string> = {
  none: '',
  letters_digits: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  lower_upper_digits: 'abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  lower_upper_digits_symbols: 'abcdefghijklmnopqrstuvwxyz:ABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789:!@#$%^&*()_+-=[]{};\'\\\\:"|<>?,./`~', // as Supabase Auth lists it (two backslashes)
};

export const isEmail = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());

/** Ban length for Supabase Auth while an account is suspended or inactive ('none' lifts it). */
export function banDuration(status: AccountStatus, until?: string | null, now = Date.now()): string {
  if (status === 'active' || status === 'pending') return 'none';
  if (status === 'suspended' && until) {
    const h = Math.ceil((Date.parse(until) - now) / 3_600_000);
    if (Number.isFinite(h) && h > 0) return `${h}h`;
  }
  return '876000h'; // until an administrator lifts it
}

export type AccessAction =
  | { action: 'login'; email: string; password: string }
  | { action: 'check_password'; password: string }
  | { action: 'invite'; email: string; role: string; first_name?: string; last_name?: string }
  | { action: 'resend' | 'revoke_invite'; id: string }
  | { action: 'set_status'; id: string; status: 'active' | 'suspended' | 'inactive'; reason?: string; until?: string | null }
  | { action: 'delete' | 'reset_password' | 'revoke_sessions'; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;

/** Validates a request body. Returns the action or a message. */
export function parseAccessAction(body: unknown): AccessAction | string {
  if (!body || typeof body !== 'object') return 'bad request';
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case 'login':
      if (!isEmail(b.email)) return 'Enter a valid email address.';
      if (!str(b.password, 200) || !(b.password as string)) return 'Enter your password.';
      return { action: 'login', email: (b.email as string).trim().toLowerCase(), password: b.password as string };
    case 'check_password':
      if (!str(b.password, 200) || !(b.password as string)) return 'Enter your password.';
      return { action: 'check_password', password: b.password as string };
    case 'invite':
      if (!isEmail(b.email)) return 'Enter a valid email address.';
      if (!str(b.role, 40) || !/^[a-z][a-z0-9_]{1,39}$/.test(b.role as string)) return 'Choose a role.';
      if ((b.first_name !== undefined && !str(b.first_name, 80)) || (b.last_name !== undefined && !str(b.last_name, 80))) return 'Name too long.';
      return { action: 'invite', email: (b.email as string).trim().toLowerCase(), role: b.role as string, first_name: (b.first_name as string) ?? '', last_name: (b.last_name as string) ?? '' };
    case 'resend': case 'revoke_invite': case 'delete': case 'reset_password': case 'revoke_sessions':
      if (!str(b.id, 36) || !UUID.test(b.id as string)) return 'bad id';
      return { action: b.action, id: b.id as string };
    case 'set_status':
      if (!str(b.id, 36) || !UUID.test(b.id as string)) return 'bad id';
      if (b.status !== 'active' && b.status !== 'suspended' && b.status !== 'inactive') return 'bad status';
      if (b.reason !== undefined && b.reason !== null && !str(b.reason, 300)) return 'Reason too long.';
      if (b.until !== undefined && b.until !== null && (!str(b.until, 40) || Number.isNaN(Date.parse(b.until as string)))) return 'bad date';
      return { action: 'set_status', id: b.id as string, status: b.status, reason: (b.reason as string) ?? undefined, until: (b.until as string) ?? null };
    default:
      return 'unknown action';
  }
}

/** Sorts Supabase Auth sign-in errors into what the app shows. Never echoes the password. */
export function classifyLoginError(status: number | undefined, message: string | undefined):
  { code: 'invalid' | 'unconfirmed' | 'blocked' | 'locked' | 'rate_limited' | 'server'; message: string; countsAsFailure: boolean } {
  const m = (message ?? '').toLowerCase();
  if (m.includes('email not confirmed')) return { code: 'unconfirmed', message: 'Confirm your email first: open the link we sent you.', countsAsFailure: false };
  if (m.includes('suspended') || m.includes('deactivated') || m.includes('banned')) {
    return { code: 'blocked', message: m.includes('deactivated') ? 'This account is deactivated. Contact your administrator.' : 'This account is suspended. Contact your administrator.', countsAsFailure: false };
  }
  if (m.includes('too many failed')) return { code: 'locked', message: 'Too many failed sign-ins. Try again later.', countsAsFailure: false };
  if (status === 429) return { code: 'rate_limited', message: 'Too many attempts. Wait a few minutes and try again.', countsAsFailure: false };
  if (status === 400 || m.includes('invalid login')) return { code: 'invalid', message: 'Wrong email or password.', countsAsFailure: true };
  return { code: 'server', message: 'Sign-in is not available right now. Try again later.', countsAsFailure: false };
}
