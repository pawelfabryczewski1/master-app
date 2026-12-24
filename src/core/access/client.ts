// Supabase Auth client, loaded only when this build has accounts turned on
// (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY), so the app without accounts stays as small as before.
import type { SupabaseClient } from '@supabase/supabase-js';
import { scoped } from '../config';
import { t } from '../i18n';

export const SUPABASE_URL: string = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/$/, '');
export const SUPABASE_ANON_KEY: string = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
export const accountsEnabled = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/** What an email link opened the app for, read before the Auth client clears the address bar. */
export type LinkFlow = 'invite' | 'recovery' | 'signup' | 'email_change' | null;
export function readLinkFlow(hash = typeof location !== 'undefined' ? location.hash : ''): { flow: LinkFlow; error?: string } {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const err = p.get('error_description');
  if (err) return { flow: null, error: err.replace(/\+/g, ' ') };
  const type = p.get('type');
  return { flow: type === 'invite' || type === 'recovery' || type === 'signup' || type === 'email_change' ? type : null };
}
export const initialLink = readLinkFlow();

let client: Promise<SupabaseClient> | null = null;
export function getClient(): Promise<SupabaseClient> {
  if (!accountsEnabled()) return Promise.reject(new Error('Accounts are not set up in this build.'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      // Email links (invitation, reset, confirmation) may be opened on another device than the one
      // that asked, so they carry the session in the link rather than needing a stored verifier.
      flowType: 'implicit',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: scoped('auth'),
    },
  }));
  return client;
}

/** Where email links should land: the app's own address. */
export const appUrl = () => `${location.origin}${import.meta.env.BASE_URL}`;

/** Calls the `access` Edge Function (sign-in with lockout and administrator actions). */
export async function accessCall<T = { ok?: boolean; error?: string }>(body: Record<string, unknown>): Promise<T & { error?: string; code?: string }> {
  const c = await getClient();
  const { data } = await c.auth.getSession();
  const token = data.session?.access_token ?? SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null) as (T & { error?: string; message?: string; msg?: string }) | null;
    if (!data) return { error: t.access.serverError(res.status) } as T & { error: string };
    // A reply from the Supabase gateway rather than the function carries message/msg instead of error.
    if (!res.ok && !data.error) return { ...data, error: data.message ?? data.msg ?? t.access.serverError(res.status) };
    return data;
  } catch {
    return { error: t.access.noConnection, code: 'offline' } as T & { error: string; code: string };
  }
}

/** Calls a database function as the signed-in user. Errors become { ok: false, error }. */
export async function rpc<T = { ok?: boolean; error?: string }>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const c = await getClient();
  const { data, error } = await c.rpc(fn, args);
  if (error) {
    const offline = /fetch|network/i.test(error.message);
    return { ok: false, error: offline ? t.access.noConnection : t.access.refused } as T;
  }
  return data as T;
}
