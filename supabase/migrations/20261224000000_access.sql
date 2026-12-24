-- User access management: accounts, roles, permissions, invitations, audit log.
--
-- Built on Supabase Auth (passwords, email verification, invitations, password reset, TOTP MFA,
-- sessions). This file adds what Auth does not have: profiles with an account status, roles and
-- permissions (RBAC), invitations, an append-only audit log, access settings and preferences.
-- Modules add permissions with add_permission() in a migration of their own.
--
-- Security model
--   * Deny by default: RLS is on for every table; anon gets nothing. A signed-in user reads only
--     their own rows unless a permission says otherwise (has_perm). Every write that changes
--     access goes through a SECURITY DEFINER function that checks the caller, refuses privilege
--     escalation and writes the audit log.
--   * Permissions are read from the database on every request (not baked into the JWT), so role
--     and permission changes, suspensions and revoked sessions take effect at once.
--   * Two Auth hooks: access_token_hook refuses tokens for suspended / inactive / locked accounts
--     and for sessions past the session or idle limit; before_user_created_hook enforces the
--     registration mode (open / approval / invitation only) and terms acceptance.
--   * The last active Super Admin can't be demoted, suspended or deleted (checked in the admin
--     functions and again by a trigger), and Super Admin permissions can't be edited.
--
-- The file is idempotent: the deploy workflow runs every migration on every deploy.

-- ───────────────────────────────── Tables ─────────────────────────────────

create table if not exists public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  label text not null,
  sort int not null default 0
);

create table if not exists public.roles (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (length(name) between 1 and 60),
  description text not null default '',
  -- Higher rank = more senior. Nobody but a Super Admin manages accounts of equal or higher rank.
  rank int not null check (rank between 1 and 100),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_key text not null references public.permissions(key) on delete cascade,
  primary key (role_id, permission_key)
);

-- One row per Supabase Auth user (created by a trigger). One role per user.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  first_name text not null default '' check (length(first_name) <= 80),
  last_name text not null default '' check (length(last_name) <= 80),
  display_name text not null default '' check (length(display_name) <= 80),
  -- Small picture as a data: URL (the app resizes it to 256 px), so no storage bucket is needed.
  avatar text check (avatar is null or (length(avatar) <= 120000 and avatar like 'data:image/%')),
  role_id text not null references public.roles(id) on update cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended', 'inactive')),
  -- Why a pending account is waiting: the invitation, the email link, or an administrator.
  pending_reason text check (pending_reason in ('invitation', 'verification', 'approval')),
  status_reason text check (length(status_reason) <= 300),
  status_changed_at timestamptz,
  suspended_until timestamptz,
  email_verified boolean not null default false,
  invited_by uuid,
  invited_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  terms_accepted_at timestamptz,
  privacy_accepted_at timestamptz,
  last_login_at timestamptz,
  last_activity_at timestamptz,
  failed_logins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_email_unique on public.profiles (lower(email));
create index if not exists profiles_role on public.profiles (role_id);
create index if not exists profiles_status on public.profiles (status);
create index if not exists profiles_created on public.profiles (created_at);
create index if not exists profiles_activity on public.profiles (last_activity_at);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id text not null references public.roles(id) on update cascade,
  first_name text not null default '',
  last_name text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired', 'failed')),
  invited_by uuid,
  user_id uuid,
  send_count int not null default 1,
  last_sent_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
-- At most one open invitation per address.
create unique index if not exists invitations_open_email on public.invitations (lower(email)) where status = 'pending';

-- Append-only. Never holds passwords, tokens or other secrets.
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_label text,
  target_id uuid,
  target_label text,
  action text not null,
  old_value jsonb,
  new_value jsonb,
  result text not null default 'success' check (result in ('success', 'failure', 'denied')),
  detail text
);
create index if not exists audit_at on public.audit_logs (at desc);
create index if not exists audit_target on public.audit_logs (target_id, at desc);
create index if not exists audit_actor on public.audit_logs (actor_id, at desc);
create index if not exists audit_action on public.audit_logs (action, at desc);

-- One row. Settings an administrator changes at run time; password rules and email verification
-- are Supabase Auth settings set at deploy time (see docs/SETUP-accounts.md).
create table if not exists public.access_settings (
  id boolean primary key default true check (id),
  registration_mode text not null default 'invite_only' check (registration_mode in ('open', 'approval', 'invite_only')),
  default_role_id text not null default 'user' references public.roles(id) on update cascade,
  guest_access boolean not null default false,
  session_max_hours int not null default 720 check (session_max_hours between 0 and 8760),
  idle_timeout_minutes int not null default 0 check (idle_timeout_minutes between 0 and 43200),
  mfa_required_roles text[] not null default '{}',
  max_failed_logins int not null default 5 check (max_failed_logins between 3 and 50),
  lockout_minutes int not null default 15 check (lockout_minutes between 1 and 1440),
  inactivity_days int not null default 0 check (inactivity_days between 0 and 3650),
  invitation_days int not null default 7 check (invitation_days between 1 and 30),
  -- Written by the deploy workflow so the app can show the rules Auth enforces.
  password_min_length int not null default 10,
  password_rule text not null default 'lower_upper_digits',
  email_verification boolean not null default true,
  bootstrap_email text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  language text not null default 'en' check (language in ('en', 'pl')),
  notifications jsonb not null default '{"product": false, "security": true, "reminders": true}'::jsonb,
  app jsonb not null default '{}'::jsonb check (pg_column_size(app) < 20000),
  updated_at timestamptz not null default now()
);

-- Last activity per sign-in session, for the idle timeout and "active sessions".
create table if not exists public.session_activity (
  session_id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  user_agent text check (length(user_agent) <= 300)
);
create index if not exists session_activity_user on public.session_activity (user_id);

create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('export', 'delete')),
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
create unique index if not exists privacy_open on public.privacy_requests (user_id, kind) where status = 'open';

-- ─────────────────────────────── Seed data ───────────────────────────────

insert into public.permissions (key, module, label, sort) values
  ('users.view',          'User management',     'View users', 10),
  ('users.create',        'User management',     'Create and invite users', 11),
  ('users.edit',          'User management',     'Edit users, reset passwords, revoke sessions', 12),
  ('users.delete',        'User management',     'Delete users', 13),
  ('users.change_role',   'User management',     'Change roles', 14),
  ('users.suspend',       'User management',     'Activate, suspend and deactivate users', 15),
  ('content.view',        'Content',             'View content', 20),
  ('content.create',      'Content',             'Create content', 21),
  ('content.edit',        'Content',             'Edit content', 22),
  ('content.publish',     'Content',             'Publish content for everyone', 23),
  ('content.delete',      'Content',             'Delete content', 24),
  ('media.upload_images', 'Media management',    'Upload images', 50),
  ('media.upload_videos', 'Media management',    'Upload videos', 51),
  ('media.replace',       'Media management',    'Replace media', 52),
  ('media.delete',        'Media management',    'Delete media', 53),
  ('personal.use',        'Personal use',        'Use the app for themselves and keep own data', 60),
  ('reports.user_analytics', 'Reports and analytics', 'View user analytics', 70),
  ('reports.export',      'Reports and analytics', 'Export reports', 72),
  ('system.settings',     'System administration', 'Manage access settings', 80),
  ('system.security',     'System administration', 'Manage security settings (registration, sessions, MFA, lockout)', 81),
  ('system.roles',        'System administration', 'Manage roles', 82),
  ('system.permissions',  'System administration', 'Manage permissions', 83),
  ('system.audit',        'System administration', 'View audit logs', 84)
on conflict (key) do update set module = excluded.module, label = excluded.label, sort = excluded.sort;

insert into public.roles (id, name, description, rank, is_system) values
  ('super_admin', 'Super Admin', 'Full access to the whole app. Can''t be changed by other administrators.', 100, true),
  ('admin', 'Administrator', 'Day-to-day administration: users, invitations, content and media.', 80, true),
  ('coach', 'Coach', 'Manages content and media. No user administration.', 50, true),
  ('user', 'Standard user', 'Uses the app: browses content and keeps own data.', 20, true),
  ('viewer', 'Viewer (read only)', 'Views content. Can''t change anything or keep own data.', 10, true)
on conflict (id) do update set is_system = true, rank = excluded.rank;

insert into public.access_settings (id) values (true) on conflict (id) do nothing;

-- Role defaults. Only added when a role has no permissions yet, so changes made in the app survive
-- a redeploy. Super Admin always holds every permission (below).
do $$
declare
  defaults jsonb := jsonb_build_object(
    'admin', jsonb_build_array('users.view','users.create','users.edit','users.delete','users.change_role','users.suspend',
      'content.view','content.create','content.edit','content.publish','content.delete',
      'media.upload_images','media.upload_videos','media.replace','media.delete',
      'personal.use','reports.user_analytics','system.audit'),
    'coach', jsonb_build_array('content.view','content.create','content.edit','content.publish',
      'media.upload_images','media.upload_videos','media.replace','personal.use'),
    'user', jsonb_build_array('content.view','personal.use'),
    'viewer', jsonb_build_array('content.view'));
  r text;
begin
  perform set_config('app.seeding', 'on', true);
  for r in select jsonb_object_keys(defaults) loop
    if not exists (select 1 from public.role_permissions where role_id = r) then
      insert into public.role_permissions (role_id, permission_key)
        select r, jsonb_array_elements_text(defaults -> r);
    end if;
  end loop;
  insert into public.role_permissions (role_id, permission_key)
    select 'super_admin', key from public.permissions on conflict do nothing;
  perform set_config('app.seeding', 'off', true);
end $$;

/**
 * For the migration of a module: adds one of its permissions and gives it to these roles. Running it again
 * keeps what administrators changed since. Super Admin always has it.
 */
create or replace function public.add_permission(p_key text, p_module text, p_label text, p_sort int, p_roles text[]) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if exists (select 1 from permissions where key = p_key) then
    update permissions set module = p_module, label = p_label, sort = p_sort where key = p_key;
    return;
  end if;
  insert into permissions (key, module, label, sort) values (p_key, p_module, p_label, p_sort);
  perform set_config('app.seeding', 'on', true);
  insert into role_permissions (role_id, permission_key)
    select id, p_key from roles where id = 'super_admin' or id = any (p_roles) on conflict do nothing;
  perform set_config('app.seeding', 'off', true);
end $$;

-- ───────────────────────────── Core helpers ─────────────────────────────

create or replace function public._settings() returns public.access_settings
language sql stable security definer set search_path = public, pg_temp as $$
  select * from access_settings where id;
$$;

create or replace function public._rank(p_role text) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select rank from roles where id = p_role), 0);
$$;

create or replace function public._role_perms(p_role text) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(permission_key order by permission_key), '{}') from role_permissions where role_id = p_role;
$$;

/** The caller's sign-in session is still valid: not revoked, not past the session or idle limit. */
create or replace function public._session_ok() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  sid uuid;
  created timestamptz;
  seen timestamptz;
  s access_settings := _settings();
begin
  begin
    sid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when others then return false;
  end;
  if sid is null then return false; end if;
  select created_at into created from auth.sessions where id = sid;
  if not found then return false; end if;
  if s.session_max_hours > 0 and created < now() - make_interval(hours => s.session_max_hours) then return false; end if;
  if s.idle_timeout_minutes > 0 then
    select last_seen_at into seen from session_activity where session_id = sid;
    if coalesce(seen, created) < now() - make_interval(mins => s.idle_timeout_minutes) then return false; end if;
  end if;
  return true;
end $$;

/** MFA: a user with a verified factor, or whose role requires MFA, must be at aal2. */
create or replace function public._mfa_ok(p_user uuid, p_role text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then return true; end if;
  if exists (select 1 from auth.mfa_factors where user_id = p_user and status = 'verified') then return false; end if;
  return not (p_role = any ((_settings()).mfa_required_roles));
end $$;

create or replace function public.is_active_user() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  return found and p.status = 'active' and _session_ok() and _mfa_ok(p.id, p.role_id);
end $$;

create or replace function public.has_perm(p_perm text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  if not found or p.status <> 'active' then return false; end if;
  if not exists (select 1 from role_permissions where role_id = p.role_id and permission_key = p_perm) then return false; end if;
  return _session_ok() and _mfa_ok(p.id, p.role_id);
end $$;

create or replace function public._label(p_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select email from profiles where id = p_id;
$$;

/** Writes one audit record as the current caller. */
create or replace function public._audit(p_action text, p_target uuid, p_old jsonb, p_new jsonb, p_result text default 'success', p_detail text default null, p_target_label text default null)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into audit_logs (actor_id, actor_label, target_id, target_label, action, old_value, new_value, result, detail)
  values (auth.uid(), _label(auth.uid()), p_target, coalesce(p_target_label, _label(p_target)), p_action, p_old, p_new, p_result, left(p_detail, 500));
$$;

create or replace function public._deny(p_action text, p_target uuid, p_reason text, p_new jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _audit(p_action, p_target, null, p_new, 'denied', p_reason);
  return jsonb_build_object('ok', false, 'error', p_reason);
end $$;

create or replace function public._is_last_super_admin(p_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from profiles where id = p_id and role_id = 'super_admin' and status = 'active')
     and (select count(*) from profiles where role_id = 'super_admin' and status = 'active') <= 1;
$$;

/**
 * Can the caller act on this account? Not on themselves (use the self-service functions), and only
 * on accounts of a lower rank unless the caller is a Super Admin.
 */
create or replace function public._can_manage(p_target uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me profiles; them profiles;
begin
  select * into me from profiles where id = auth.uid();
  select * into them from profiles where id = p_target;
  if them.id is null then return 'User not found.'; end if;
  if them.id = me.id then return 'You can''t change your own account here.'; end if;
  if me.role_id <> 'super_admin' and _rank(them.role_id) >= _rank(me.role_id) then
    return 'Only a Super Admin can change this account.';
  end if;
  return null;
end $$;

/** Can the caller give this role? Super Admin: any. Others: a lower rank and no permission they lack. */
create or replace function public._can_assign(p_role text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if not exists (select 1 from roles where id = p_role) then return 'Unknown role.'; end if;
  if me.role_id = 'super_admin' then return null; end if;
  if _rank(p_role) >= _rank(me.role_id) then return 'You can only give roles below your own.'; end if;
  if not (_role_perms(p_role) <@ _role_perms(me.role_id)) then return 'That role has permissions you don''t have.'; end if;
  return null;
end $$;

-- ─────────────────────────────── Triggers ───────────────────────────────

create or replace function public._touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists profiles_updated on public.profiles;
create trigger profiles_updated before update on public.profiles for each row execute function public._touch_updated_at();
drop trigger if exists roles_updated on public.roles;
create trigger roles_updated before update on public.roles for each row execute function public._touch_updated_at();

/** Backstop: the last active Super Admin stays an active Super Admin. */
create or replace function public._protect_last_super_admin() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.role_id = 'super_admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role_id <> 'super_admin' or new.status <> 'active')
     and not exists (select 1 from profiles where role_id = 'super_admin' and status = 'active' and id <> old.id) then
    raise exception 'The last active Super Admin can''t be removed, demoted or deactivated.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists profiles_last_super_admin on public.profiles;
create trigger profiles_last_super_admin before update of role_id, status or delete on public.profiles
  for each row execute function public._protect_last_super_admin();

/** Users may edit only their names and picture on their own row (column grants below); this keeps the rest. */
-- SECURITY INVOKER on purpose: current_user is then the caller (authenticated) for a direct update,
-- and the function owner for updates made inside the admin functions.
create or replace function public._guard_profile_self_update() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id <> old.id or new.email <> old.email or new.role_id <> old.role_id or new.status <> old.status
       or new.pending_reason is distinct from old.pending_reason or new.locked_until is distinct from old.locked_until
       or new.failed_logins <> old.failed_logins or new.invited_by is distinct from old.invited_by then
      raise exception 'Not allowed.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_self_guard on public.profiles;
create trigger profiles_self_guard before update on public.profiles for each row execute function public._guard_profile_self_update();

/** Super Admin's permissions can't be edited; it always has every permission. */
create or replace function public._protect_super_admin_perms() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('app.seeding', true), 'off') <> 'on'
     and (case when tg_op = 'DELETE' then old.role_id else new.role_id end) = 'super_admin' then
    raise exception 'Super Admin permissions can''t be changed.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists role_permissions_super_admin on public.role_permissions;
create trigger role_permissions_super_admin before insert or update or delete on public.role_permissions
  for each row execute function public._protect_super_admin_perms();

/** Audit records can't be changed or deleted (only purged by the retention job). */
create or replace function public._audit_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.audit_purge', true), 'off') = 'on' and old.at < now() - interval '730 days' then
    return old;
  end if;
  raise exception 'Audit records are append-only.' using errcode = '42501';
end $$;
drop trigger if exists audit_append_only on public.audit_logs;
create trigger audit_append_only before update or delete on public.audit_logs
  for each row execute function public._audit_append_only();
drop trigger if exists audit_no_truncate on public.audit_logs;
create trigger audit_no_truncate before truncate on public.audit_logs
  for each statement execute function public._audit_append_only();

/** A new Auth user gets a profile: invited (role from the invitation), bootstrap Super Admin, or self-registered. */
create or replace function public._on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s access_settings := _settings();
  inv invitations;
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  role text;
  st text;
  reason text;
begin
  select * into inv from invitations where lower(email) = lower(new.email) and status = 'pending' and expires_at > now()
    order by created_at desc limit 1;
  if inv.id is not null then
    role := inv.role_id; st := 'pending'; reason := 'invitation';
    update invitations set user_id = new.id where id = inv.id;
  else
    role := s.default_role_id;
    -- Self-registration never gets an administrative role, whatever the default says.
    if _role_perms(role) && array['users.view','users.create','users.edit','users.delete','users.change_role','users.suspend',
        'system.settings','system.security','system.roles','system.permissions','system.audit'] then
      role := 'user';
    end if;
    if new.email_confirmed_at is null then st := 'pending'; reason := 'verification';
    elsif s.registration_mode = 'approval' then st := 'pending'; reason := 'approval';
    else st := 'active'; reason := null;
    end if;
  end if;

  insert into profiles (id, email, first_name, last_name, display_name, role_id, status, pending_reason, status_changed_at,
                        email_verified, invited_by, invited_at, terms_accepted_at, privacy_accepted_at)
  values (new.id, new.email,
          left(coalesce(nullif(inv.first_name, ''), meta ->> 'first_name', ''), 80),
          left(coalesce(nullif(inv.last_name, ''), meta ->> 'last_name', ''), 80),
          left(coalesce(meta ->> 'display_name', ''), 80),
          role, st, reason, now(), new.email_confirmed_at is not null, inv.invited_by, case when inv.id is not null then now() end,
          case when (meta ->> 'terms_accepted') = 'true' then now() end,
          case when (meta ->> 'privacy_accepted') = 'true' then now() end)
  on conflict (id) do nothing;
  insert into user_preferences (user_id) values (new.id) on conflict do nothing;

  insert into audit_logs (actor_id, actor_label, target_id, target_label, action, new_value, detail)
  values (coalesce(inv.invited_by, new.id), coalesce(_label(inv.invited_by), new.email), new.id, new.email,
          case when inv.id is not null then 'account.created_by_invitation' else 'account.registered' end,
          jsonb_build_object('role', role, 'status', st, 'pending_reason', reason), null);
  return new;
end $$;
drop trigger if exists app_auth_user_created on auth.users;
create trigger app_auth_user_created after insert on auth.users for each row execute function public._on_auth_user_created();

/** Email confirmed or changed in Auth: keep the profile in step. */
create or replace function public._on_auth_user_updated() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles; s access_settings := _settings();
begin
  select * into p from profiles where id = new.id;
  if not found then return new; end if;
  if new.email is distinct from old.email and new.email is not null then
    update profiles set email = new.email where id = new.id;
    insert into audit_logs (actor_id, actor_label, target_id, target_label, action, old_value, new_value)
    values (new.id, old.email, new.id, new.email, 'account.email_changed', jsonb_build_object('email', old.email), jsonb_build_object('email', new.email));
  end if;
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update profiles set email_verified = true where id = new.id;
    if p.status = 'pending' and p.pending_reason = 'verification' then
      update profiles set status = case when s.registration_mode = 'approval' then 'pending' else 'active' end,
             pending_reason = case when s.registration_mode = 'approval' then 'approval' end,
             status_changed_at = now()
       where id = new.id;
      insert into audit_logs (actor_id, actor_label, target_id, target_label, action, new_value)
      values (new.id, new.email, new.id, new.email, 'account.email_verified',
              jsonb_build_object('status', case when s.registration_mode = 'approval' then 'pending' else 'active' end));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists app_auth_user_updated on auth.users;
create trigger app_auth_user_updated after update of email, email_confirmed_at on auth.users for each row execute function public._on_auth_user_updated();

-- ─────────────────────────────── Auth hooks ───────────────────────────────

/** Custom access token hook: no tokens for blocked accounts or expired sessions; adds user_role. */
create or replace function public.access_token_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  p profiles;
  s access_settings := _settings();
  sid uuid := nullif(event -> 'claims' ->> 'session_id', '')::uuid;
  created timestamptz;
  seen timestamptz;
  claims jsonb := event -> 'claims';
begin
  select * into p from profiles where id = (event ->> 'user_id')::uuid;
  if found then
    if p.status = 'suspended' then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This account is suspended. Contact your administrator.'));
    elsif p.status = 'inactive' then
      return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This account is deactivated. Contact your administrator.'));
    elsif p.locked_until > now() then
      return jsonb_build_object('error', jsonb_build_object('http_code', 429, 'message', 'Too many failed sign-ins. Try again later.'));
    end if;
  end if;
  if sid is not null then
    select created_at into created from auth.sessions where id = sid;
    if created is not null and s.session_max_hours > 0 and created < now() - make_interval(hours => s.session_max_hours) then
      return jsonb_build_object('error', jsonb_build_object('http_code', 401, 'message', 'Your session has expired. Please sign in again.'));
    end if;
    if created is not null and s.idle_timeout_minutes > 0 then
      select last_seen_at into seen from session_activity where session_id = sid;
      if coalesce(seen, created) < now() - make_interval(mins => s.idle_timeout_minutes) then
        return jsonb_build_object('error', jsonb_build_object('http_code', 401, 'message', 'You were signed out after a period of inactivity.'));
      end if;
    end if;
  end if;
  claims := jsonb_set(claims, '{user_role}', to_jsonb(coalesce(p.role_id, 'none')));
  return jsonb_build_object('claims', claims);
end $$;

/** Before user created hook: registration mode and terms. Invited addresses always pass. */
create or replace function public.before_user_created_hook(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  em text := lower(event -> 'user' ->> 'email');
  meta jsonb := coalesce(event -> 'user' -> 'user_metadata', '{}'::jsonb);
  s access_settings := _settings();
begin
  if exists (select 1 from invitations where lower(email) = em and status = 'pending' and expires_at > now()) then
    return '{}'::jsonb;
  end if;
  if s.registration_mode = 'invite_only' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Registration is by invitation only.'));
  end if;
  if coalesce(meta ->> 'terms_accepted', '') <> 'true' or coalesce(meta ->> 'privacy_accepted', '') <> 'true' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Please accept the terms and the privacy policy.'));
  end if;
  return '{}'::jsonb;
end $$;

-- ─────────────────────────── Self-service (any user) ───────────────────────────

/** Everything the app needs after sign-in. Works for pending / blocked users too, so the app can say why. */
create or replace function public.me() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p profiles; s access_settings := _settings(); active boolean;
begin
  select * into p from profiles where id = auth.uid();
  if not found then return null; end if;
  active := p.status = 'active' and _session_ok() and _mfa_ok(p.id, p.role_id);
  return jsonb_build_object(
    'profile', to_jsonb(p) - 'failed_logins' - 'locked_until',
    'role', (select to_jsonb(r) from roles r where r.id = p.role_id),
    'permissions', case when active then to_jsonb(_role_perms(p.role_id)) else '[]'::jsonb end,
    'session_ok', _session_ok(),
    'mfa_ok', _mfa_ok(p.id, p.role_id),
    'mfa_required', p.role_id = any (s.mfa_required_roles),
    'idle_timeout_minutes', s.idle_timeout_minutes,
    'preferences', (select to_jsonb(u) - 'user_id' from user_preferences u where u.user_id = p.id));
end $$;

/** Settings the sign-in and registration screens may show before anyone signs in. */
create or replace function public.public_access_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('registration_mode', registration_mode, 'guest_access', guest_access,
    'password_min_length', password_min_length, 'password_rule', password_rule, 'email_verification', email_verification)
  from access_settings where id;
$$;

/** Called by the app while in use (throttled): last activity and the idle timer. */
create or replace function public.touch_activity(p_user_agent text default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if auth.uid() is null or sid is null or not _session_ok() then return false; end if;
  update profiles set last_activity_at = now() where id = auth.uid() and status in ('active', 'pending');
  insert into session_activity (session_id, user_id, last_seen_at, user_agent) values (sid, auth.uid(), now(), left(p_user_agent, 300))
    on conflict (session_id) do update set last_seen_at = now(), user_agent = coalesce(excluded.user_agent, session_activity.user_agent);
  return true;
end $$;

/** Invited user set their password: the invitation is complete and the account active. */
create or replace function public.complete_invitation() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  if not found or p.status <> 'pending' or p.pending_reason <> 'invitation' then return jsonb_build_object('ok', false, 'error', 'Nothing to complete.'); end if;
  if not exists (select 1 from auth.users where id = p.id and email_confirmed_at is not null) then
    return jsonb_build_object('ok', false, 'error', 'Open the link in your invitation email first.');
  end if;
  update profiles set status = 'active', pending_reason = null, status_changed_at = now(), email_verified = true where id = p.id;
  update invitations set status = 'accepted', accepted_at = now() where user_id = p.id and status = 'pending';
  perform _audit('account.activated', p.id, jsonb_build_object('status', 'pending'), jsonb_build_object('status', 'active'), 'success', 'Invitation accepted');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_sessions() returns table (id uuid, created_at timestamptz, last_seen_at timestamptz, user_agent text, current boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.created_at, coalesce(a.last_seen_at, s.updated_at, s.created_at), coalesce(a.user_agent, s.user_agent),
         s.id::text = auth.jwt() ->> 'session_id'
  from auth.sessions s left join session_activity a on a.session_id = s.id
  where s.user_id = auth.uid()
  order by 3 desc;
$$;

/** Sign out one of my sessions, or all the others. */
create or replace function public.revoke_my_sessions(p_session uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; cur text := auth.jwt() ->> 'session_id';
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'Not signed in.'); end if;
  delete from auth.sessions where user_id = auth.uid() and (case when p_session is null then id::text <> coalesce(cur, '') else id = p_session end);
  get diagnostics n = row_count;
  delete from session_activity where user_id = auth.uid() and session_id not in (select id from auth.sessions where user_id = auth.uid());
  perform _audit('session.revoked', auth.uid(), null, jsonb_build_object('sessions', n, 'scope', case when p_session is null then 'others' else 'one' end));
  return jsonb_build_object('ok', true, 'revoked', n);
end $$;

create or replace function public.request_privacy(p_kind text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or p_kind not in ('export', 'delete') then return jsonb_build_object('ok', false, 'error', 'Not allowed.'); end if;
  insert into privacy_requests (user_id, kind, note) values (auth.uid(), p_kind, left(p_note, 500)) on conflict do nothing;
  perform _audit('privacy.' || p_kind || '_requested', auth.uid(), null, null);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cancel_privacy_request(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update privacy_requests set status = 'rejected', resolved_at = now(), resolved_by = auth.uid(), note = 'Cancelled by the user'
   where id = p_id and user_id = auth.uid() and status = 'open';
  perform _audit('privacy.request_cancelled', auth.uid(), null, jsonb_build_object('request', p_id));
  return jsonb_build_object('ok', true);
end $$;

/** All the server holds about me, as one JSON document. */
create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return null; end if;
  perform _audit('privacy.export', auth.uid(), null, null);
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'failed_logins' - 'locked_until' from profiles p where id = auth.uid()),
    'preferences', (select to_jsonb(u) from user_preferences u where user_id = auth.uid()),
    'privacy_requests', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from privacy_requests r where user_id = auth.uid()),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from my_sessions() s),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'action', action, 'result', result) order by at desc), '[]')
                 from (select * from audit_logs where target_id = auth.uid() or actor_id = auth.uid() order by at desc limit 500) a));
end $$;

-- ────────────────────────── Administration functions ──────────────────────────
-- All return {ok, error?}. A refusal is recorded in the audit log as 'denied'.

create or replace function public.admin_user_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not has_perm('users.view') then return null; end if;
  return jsonb_build_object(
    'total', (select count(*) from profiles),
    'active', (select count(*) from profiles where status = 'active'),
    'inactive', (select count(*) from profiles where status = 'inactive'),
    'suspended', (select count(*) from profiles where status = 'suspended'),
    'pending', (select count(*) from profiles where status = 'pending'),
    'awaiting_approval', (select count(*) from profiles where status = 'pending' and pending_reason = 'approval'),
    'pending_invitations', (select count(*) from invitations where status = 'pending' and expires_at > now()),
    'new_30d', (select count(*) from profiles where created_at > now() - interval '30 days'),
    'recently_active_7d', (select count(*) from profiles where last_activity_at > now() - interval '7 days'),
    'deletion_requests', (select count(*) from privacy_requests where kind = 'delete' and status = 'open'));
end $$;

/** One user's profile for the admin screen.  */
create or replace function public.admin_get_user(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles;
begin
  if not has_perm('users.view') then return _deny('user.viewed', p_id, 'Missing permission users.view'); end if;
  select * into p from profiles where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'User not found.'); end if;
  return jsonb_build_object('ok', true,
    'profile', to_jsonb(p),
    'role', (select to_jsonb(r) from roles r where r.id = p.role_id),
    'mfa_enabled', exists (select 1 from auth.mfa_factors where user_id = p_id and status = 'verified'),
    'sessions', (select count(*) from auth.sessions where user_id = p_id),
    'invitation', (select to_jsonb(i) from invitations i where i.user_id = p_id or lower(i.email) = lower(p.email) order by created_at desc limit 1),
    'privacy_requests', (select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc), '[]') from privacy_requests r where user_id = p_id),
    'manage_error', _can_manage(p_id));
end $$;

create or replace function public.admin_update_user(p_id uuid, p_first text, p_last text, p_display text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles; err text;
begin
  if not has_perm('users.edit') then return _deny('user.edited', p_id, 'Missing permission users.edit'); end if;
  err := _can_manage(p_id);
  if err is not null then return _deny('user.edited', p_id, err); end if;
  select * into p from profiles where id = p_id;
  update profiles set first_name = left(coalesce(p_first, ''), 80), last_name = left(coalesce(p_last, ''), 80),
         display_name = left(coalesce(p_display, ''), 80) where id = p_id;
  perform _audit('user.edited', p_id, jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'display_name', p.display_name),
                 jsonb_build_object('first_name', p_first, 'last_name', p_last, 'display_name', p_display));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_change_role(p_id uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles; err text;
begin
  if not has_perm('users.change_role') then return _deny('user.role_changed', p_id, 'Missing permission users.change_role', jsonb_build_object('role', p_role)); end if;
  err := coalesce(_can_manage(p_id), _can_assign(p_role));
  if err is not null then return _deny('user.role_changed', p_id, err, jsonb_build_object('role', p_role)); end if;
  select * into p from profiles where id = p_id;
  if p.role_id = p_role then return jsonb_build_object('ok', true); end if;
  if p_role <> 'super_admin' and _is_last_super_admin(p_id) then
    return _deny('user.role_changed', p_id, 'This is the last active Super Admin.', jsonb_build_object('role', p_role));
  end if;
  update profiles set role_id = p_role where id = p_id;
  perform _audit('user.role_changed', p_id, jsonb_build_object('role', p.role_id), jsonb_build_object('role', p_role));
  return jsonb_build_object('ok', true);
end $$;

/**
 * Status changes: activate (also approves a pending account), suspend (optionally until a date),
 * deactivate, reactivate. Suspend and deactivate sign the user out everywhere at once.
 */
create or replace function public.admin_set_status(p_id uuid, p_status text, p_reason text default null, p_until timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles; err text; act text;
begin
  act := case p_status when 'active' then 'user.activated' when 'suspended' then 'user.suspended' when 'inactive' then 'user.deactivated' else 'user.status_changed' end;
  if p_status not in ('active', 'suspended', 'inactive') then return jsonb_build_object('ok', false, 'error', 'Unknown status.'); end if;
  if not has_perm('users.suspend') then return _deny(act, p_id, 'Missing permission users.suspend'); end if;
  err := _can_manage(p_id);
  if err is not null then return _deny(act, p_id, err); end if;
  select * into p from profiles where id = p_id;
  if p_status <> 'active' and _is_last_super_admin(p_id) then return _deny(act, p_id, 'This is the last active Super Admin.'); end if;
  if p_status = 'active' and p.status = 'pending' and p.pending_reason in ('verification', 'invitation') then
    return jsonb_build_object('ok', false, 'error', 'The user has to confirm their email first.');
  end if;
  update profiles set status = p_status, pending_reason = null, status_reason = left(p_reason, 300), status_changed_at = now(),
         suspended_until = case when p_status = 'suspended' then p_until end,
         approved_by = case when p.status = 'pending' and p_status = 'active' then auth.uid() else approved_by end,
         approved_at = case when p.status = 'pending' and p_status = 'active' then now() else approved_at end,
         locked_until = case when p_status = 'active' then null else locked_until end,
         failed_logins = case when p_status = 'active' then 0 else failed_logins end
   where id = p_id;
  if p_status <> 'active' then
    delete from auth.sessions where user_id = p_id;
    delete from session_activity where user_id = p_id;
  end if;
  perform _audit(case when p.status = 'pending' and p_status = 'active' then 'user.approved' else act end, p_id,
                 jsonb_build_object('status', p.status), jsonb_build_object('status', p_status, 'until', p_until), 'success', p_reason);
  return jsonb_build_object('ok', true, 'email', p.email);
end $$;

create or replace function public.admin_revoke_sessions(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare err text; n int;
begin
  if not has_perm('users.edit') then return _deny('session.revoked', p_id, 'Missing permission users.edit'); end if;
  err := _can_manage(p_id);
  if err is not null then return _deny('session.revoked', p_id, err); end if;
  delete from auth.sessions where user_id = p_id;
  get diagnostics n = row_count;
  delete from session_activity where user_id = p_id;
  perform _audit('session.revoked', p_id, null, jsonb_build_object('sessions', n, 'scope', 'all'));
  return jsonb_build_object('ok', true, 'revoked', n);
end $$;

/** Checks for actions the access function then completes with the Auth admin API. */
create or replace function public.admin_check(p_action text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare err text; perm text; p profiles;
begin
  perm := case p_action when 'delete' then 'users.delete' when 'reset_password' then 'users.edit' else null end;
  if perm is null then return jsonb_build_object('ok', false, 'error', 'Unknown action.'); end if;
  if not has_perm(perm) then return _deny('user.' || p_action, p_id, 'Missing permission ' || perm); end if;
  err := _can_manage(p_id);
  if err is null and p_action = 'delete' and _is_last_super_admin(p_id) then err := 'This is the last active Super Admin.'; end if;
  if err is not null then return _deny('user.' || p_action, p_id, err); end if;
  select * into p from profiles where id = p_id;
  perform _audit(case p_action when 'delete' then 'user.deleted' else 'user.password_reset_requested' end, p_id,
                 case when p_action = 'delete' then jsonb_build_object('role', p.role_id, 'status', p.status) end, null,
                 'success', null, case when p_action = 'delete' then regexp_replace(p.email, '^(.).*@', '\1***@') end);
  if p_action = 'delete' then
    update privacy_requests set status = 'done', resolved_at = now(), resolved_by = auth.uid() where user_id = p_id and status = 'open';
  end if;
  return jsonb_build_object('ok', true, 'email', p.email);
end $$;

/** First step of an invitation; the access function then sends the email through Supabase Auth. */
create or replace function public.admin_create_invitation(p_email text, p_role text, p_first text default '', p_last text default '') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare err text; inv invitations; em text := lower(trim(p_email)); s access_settings := _settings();
begin
  if not has_perm('users.create') then return _deny('invitation.created', null, 'Missing permission users.create', jsonb_build_object('email', em)); end if;
  err := _can_assign(p_role);
  if err is not null then return _deny('invitation.created', null, err, jsonb_build_object('email', em, 'role', p_role)); end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Enter a valid email address.'); end if;
  if exists (select 1 from profiles where lower(email) = em) then return jsonb_build_object('ok', false, 'error', 'There is already an account with this email.'); end if;
  update invitations set status = 'expired' where lower(email) = em and status = 'pending' and expires_at <= now();
  if exists (select 1 from invitations where lower(email) = em and status = 'pending') then
    return jsonb_build_object('ok', false, 'error', 'This address already has an open invitation. Resend it instead.');
  end if;
  insert into invitations (email, role_id, first_name, last_name, invited_by, expires_at)
  values (em, p_role, left(coalesce(p_first, ''), 80), left(coalesce(p_last, ''), 80), auth.uid(), now() + make_interval(days => s.invitation_days))
  returning * into inv;
  perform _audit('invitation.created', null, null, jsonb_build_object('email', em, 'role', p_role), 'success', null, em);
  return jsonb_build_object('ok', true, 'id', inv.id, 'email', em);
end $$;

create or replace function public.admin_invitation_action(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare inv invitations; err text; s access_settings := _settings();
begin
  if not has_perm('users.create') then return _deny('invitation.' || p_action, null, 'Missing permission users.create'); end if;
  select * into inv from invitations where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'Invitation not found.'); end if;
  err := _can_assign(inv.role_id);
  if err is not null then return _deny('invitation.' || p_action, inv.user_id, err); end if;
  if p_action = 'resend' then
    if inv.status not in ('pending', 'expired', 'failed') then return jsonb_build_object('ok', false, 'error', 'This invitation is closed.'); end if;
    update invitations set status = 'pending', send_count = send_count + 1, last_sent_at = now(),
           expires_at = now() + make_interval(days => s.invitation_days) where id = p_id;
    perform _audit('invitation.resent', inv.user_id, null, jsonb_build_object('email', inv.email, 'count', inv.send_count + 1), 'success', null, inv.email);
  elsif p_action = 'revoke' then
    if inv.status <> 'pending' and inv.status <> 'failed' then return jsonb_build_object('ok', false, 'error', 'This invitation is closed.'); end if;
    update invitations set status = 'revoked' where id = p_id;
    perform _audit('invitation.revoked', inv.user_id, null, jsonb_build_object('email', inv.email), 'success', null, inv.email);
  else
    return jsonb_build_object('ok', false, 'error', 'Unknown action.');
  end if;
  -- The pending Auth user is removed on revoke only if it never confirmed.
  return jsonb_build_object('ok', true, 'email', inv.email, 'user_id', inv.user_id,
    'remove_user', p_action = 'revoke' and inv.user_id is not null
      and exists (select 1 from profiles where id = inv.user_id and status = 'pending' and pending_reason = 'invitation'));
end $$;

/** Service role only: the email could not be sent. */
create or replace function public.invitation_failed(p_id uuid, p_error text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update invitations set status = 'failed' where id = p_id;
  insert into audit_logs (action, target_label, result, detail) select 'invitation.sent', email, 'failure', left(p_error, 300) from invitations where id = p_id;
$$;

create or replace function public.admin_resolve_privacy(p_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r privacy_requests;
begin
  select * into r from privacy_requests where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'Request not found.'); end if;
  if not has_perm('users.edit') then return _deny('privacy.resolved', r.user_id, 'Missing permission users.edit'); end if;
  if p_status not in ('done', 'rejected') then return jsonb_build_object('ok', false, 'error', 'Unknown status.'); end if;
  update privacy_requests set status = p_status, note = coalesce(left(p_note, 500), note), resolved_at = now(), resolved_by = auth.uid() where id = p_id;
  perform _audit('privacy.' || r.kind || '_' || p_status, r.user_id, null, null, 'success', p_note);
  return jsonb_build_object('ok', true);
end $$;

-- Roles and permissions (Super Admin: system.roles / system.permissions).

create or replace function public.admin_save_role(p_id text, p_name text, p_description text, p_rank int, p_permissions text[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r roles; old_perms text[]; bad text[];
begin
  if not (has_perm('system.roles') and has_perm('system.permissions')) then
    return _deny('role.saved', null, 'Missing permission system.roles', jsonb_build_object('role', p_id));
  end if;
  if p_id = 'super_admin' then return _deny('role.saved', null, 'Super Admin can''t be changed.', jsonb_build_object('role', p_id)); end if;
  if p_rank is null or p_rank < 1 or p_rank > 99 then return jsonb_build_object('ok', false, 'error', 'Rank must be between 1 and 99.'); end if;
  if p_id !~ '^[a-z][a-z0-9_]{1,39}$' then return jsonb_build_object('ok', false, 'error', 'Role id: lower-case letters, digits and _.'); end if;
  select array_agg(x) into bad from unnest(p_permissions) x where x not in (select key from permissions);
  if bad is not null then return jsonb_build_object('ok', false, 'error', 'Unknown permissions: ' || array_to_string(bad, ', ')); end if;
  select * into r from roles where id = p_id;
  old_perms := _role_perms(p_id);
  if found then
    -- System roles keep their rank so the built-in order (Admin > Coach > User > Viewer) holds.
    update roles set name = left(p_name, 60), description = left(coalesce(p_description, ''), 300),
           rank = case when is_system then rank else p_rank end where id = p_id;
  else
    insert into roles (id, name, description, rank, is_system) values (p_id, left(p_name, 60), left(coalesce(p_description, ''), 300), p_rank, false);
  end if;
  delete from role_permissions where role_id = p_id and permission_key <> all (p_permissions);
  insert into role_permissions (role_id, permission_key) select p_id, x from unnest(p_permissions) x on conflict do nothing;
  perform _audit(case when r.id is null then 'role.created' else 'role.changed' end, null,
                 case when r.id is not null then jsonb_build_object('name', r.name, 'rank', r.rank, 'permissions', old_perms) end,
                 jsonb_build_object('role', p_id, 'name', p_name, 'rank', p_rank, 'permissions', _role_perms(p_id)), 'success', null, 'role ' || p_id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_delete_role(p_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r roles;
begin
  if not has_perm('system.roles') then return _deny('role.deleted', null, 'Missing permission system.roles', jsonb_build_object('role', p_id)); end if;
  select * into r from roles where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'Role not found.'); end if;
  if r.is_system then return jsonb_build_object('ok', false, 'error', 'Built-in roles can''t be deleted.'); end if;
  if exists (select 1 from profiles where role_id = p_id) or exists (select 1 from invitations where role_id = p_id and status = 'pending')
     or (_settings()).default_role_id = p_id then
    return jsonb_build_object('ok', false, 'error', 'Move its users, open invitations and the default role to another role first.');
  end if;
  perform _audit('role.deleted', null, jsonb_build_object('role', p_id, 'name', r.name, 'permissions', _role_perms(p_id)), null, 'success', null, 'role ' || p_id);
  delete from roles where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

/** Access settings. Security-sensitive keys need system.security (Super Admin); the rest system.settings. */
create or replace function public.admin_update_settings(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old access_settings := _settings();
  sensitive text[] := array['registration_mode', 'guest_access', 'session_max_hours', 'idle_timeout_minutes', 'mfa_required_roles', 'max_failed_logins', 'lockout_minutes'];
  general text[] := array['default_role_id', 'inactivity_days', 'invitation_days'];
  k text;
  new_row access_settings;
begin
  for k in select jsonb_object_keys(p) loop
    if k = any (sensitive) then
      if not has_perm('system.security') then return _deny('settings.changed', null, 'Only a Super Admin can change ' || k, p); end if;
    elsif k = any (general) then
      if not has_perm('system.settings') then return _deny('settings.changed', null, 'Missing permission system.settings', p); end if;
    else
      return jsonb_build_object('ok', false, 'error', 'Unknown setting ' || k);
    end if;
  end loop;
  if p ? 'default_role_id' and (_role_perms(p ->> 'default_role_id') && array['users.view','users.create','users.edit','users.delete','users.change_role','users.suspend',
       'system.settings','system.security','system.roles','system.permissions','system.audit']) then
    return _deny('settings.changed', null, 'The default role can''t include administrative permissions.', p);
  end if;
  begin
    update access_settings set
      registration_mode = coalesce(p ->> 'registration_mode', registration_mode),
      guest_access = coalesce((p ->> 'guest_access')::boolean, guest_access),
      default_role_id = coalesce(p ->> 'default_role_id', default_role_id),
      session_max_hours = coalesce((p ->> 'session_max_hours')::int, session_max_hours),
      idle_timeout_minutes = coalesce((p ->> 'idle_timeout_minutes')::int, idle_timeout_minutes),
      mfa_required_roles = case when p ? 'mfa_required_roles' then array(select jsonb_array_elements_text(p -> 'mfa_required_roles')) else mfa_required_roles end,
      max_failed_logins = coalesce((p ->> 'max_failed_logins')::int, max_failed_logins),
      lockout_minutes = coalesce((p ->> 'lockout_minutes')::int, lockout_minutes),
      inactivity_days = coalesce((p ->> 'inactivity_days')::int, inactivity_days),
      invitation_days = coalesce((p ->> 'invitation_days')::int, invitation_days),
      updated_at = now(), updated_by = auth.uid()
    where id returning * into new_row;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'Invalid value: ' || sqlerrm);
  end;
  perform _audit('settings.changed', null,
    (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(old)) where key in (select jsonb_object_keys(p))),
    (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(new_row)) where key in (select jsonb_object_keys(p))), 'success', null, 'access settings');
  return jsonb_build_object('ok', true);
end $$;

-- Sign-in bookkeeping (service role only, called by the access function).

/** Is the address locked out right now? Returns seconds left, 0 when free. */
create or replace function public.login_guard(p_email text) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(greatest(0, ceil(extract(epoch from (locked_until - now()))))::int, 0)
  from (select max(locked_until) locked_until from profiles where lower(email) = lower(p_email)) x;
$$;

create or replace function public.login_record(p_email text, p_success boolean, p_detail text default null) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare p profiles; s access_settings := _settings(); fails int;
begin
  select * into p from profiles where lower(email) = lower(p_email);
  if p_success then
    update profiles set failed_logins = 0, locked_until = null, last_login_at = now(), last_activity_at = now() where id = p.id;
    insert into audit_logs (actor_id, actor_label, target_id, target_label, action, result) values (p.id, p.email, p.id, p.email, 'login.success', 'success');
    return 0;
  end if;
  if p.id is not null then
    fails := p.failed_logins + 1;
    update profiles set failed_logins = case when fails >= s.max_failed_logins then 0 else fails end,
           locked_until = case when fails >= s.max_failed_logins then now() + make_interval(mins => s.lockout_minutes) else locked_until end
     where id = p.id;
  end if;
  insert into audit_logs (actor_id, actor_label, target_id, target_label, action, result, detail)
  values (p.id, coalesce(p.email, lower(left(p_email, 120))), p.id, coalesce(p.email, lower(left(p_email, 120))),
          case when p.id is not null and fails >= s.max_failed_logins then 'login.locked' else 'login.failed' end, 'failure', left(p_detail, 200));
  return case when p.id is not null and fails >= s.max_failed_logins then s.lockout_minutes * 60 else 0 end;
end $$;

/** Daily: end timed suspensions, apply the inactivity policy, expire invitations, purge old audit records. */
create or replace function public.access_maintenance() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s access_settings := _settings(); r record;
begin
  for r in update profiles set status = 'active', suspended_until = null, status_changed_at = now(), status_reason = 'Suspension ended'
            where status = 'suspended' and suspended_until is not null and suspended_until <= now() returning id, email loop
    insert into audit_logs (actor_label, target_id, target_label, action, old_value, new_value) values ('system', r.id, r.email, 'user.reactivated', '{"status":"suspended"}', '{"status":"active"}');
  end loop;
  if s.inactivity_days > 0 then
    for r in update profiles set status = 'inactive', status_changed_at = now(), status_reason = 'No activity for ' || s.inactivity_days || ' days'
              where status = 'active' and role_id <> 'super_admin' and coalesce(last_activity_at, created_at) < now() - make_interval(days => s.inactivity_days)
              returning id, email loop
      delete from auth.sessions where user_id = r.id;
      insert into audit_logs (actor_label, target_id, target_label, action, old_value, new_value, detail)
      values ('system', r.id, r.email, 'user.deactivated', '{"status":"active"}', '{"status":"inactive"}', 'Inactivity policy');
    end loop;
  end if;
  update invitations set status = 'expired' where status = 'pending' and expires_at <= now();
  perform set_config('app.audit_purge', 'on', true);
  delete from audit_logs where at < now() - interval '730 days';
  perform set_config('app.audit_purge', 'off', true);
end $$;

/** Deploy workflow: invite the first Super Admin when there is none. Returns true when an invitation is needed. */
create or replace function public.bootstrap_super_admin(p_email text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare em text := lower(trim(p_email));
begin
  if em is null or em = '' then return false; end if;
  update access_settings set bootstrap_email = em where id;
  if exists (select 1 from profiles where role_id = 'super_admin' and status in ('active', 'pending')) then return false; end if;
  if exists (select 1 from profiles where lower(email) = em) then
    perform set_config('app.seeding', 'on', true);
    update profiles set role_id = 'super_admin', status = 'active', pending_reason = null where lower(email) = em;
    insert into audit_logs (actor_label, target_label, action, new_value) values ('deploy', em, 'user.role_changed', '{"role":"super_admin"}');
    return false;
  end if;
  update invitations set status = 'expired' where lower(email) = em and status = 'pending' and role_id <> 'super_admin';
  if not exists (select 1 from invitations where lower(email) = em and status = 'pending') then
    insert into invitations (email, role_id, expires_at) values (em, 'super_admin', now() + interval '30 days');
    insert into audit_logs (actor_label, target_label, action, new_value) values ('deploy', em, 'invitation.created', '{"role":"super_admin"}');
  end if;
  return true;
end $$;

-- ──────────────────────────────── Grants & RLS ────────────────────────────────

alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;
alter table public.access_settings enable row level security;
alter table public.user_preferences enable row level security;
alter table public.session_activity enable row level security;
alter table public.privacy_requests enable row level security;

revoke all on public.permissions, public.roles, public.role_permissions, public.profiles, public.invitations, public.audit_logs,
  public.access_settings, public.user_preferences, public.session_activity, public.privacy_requests
  from anon, authenticated;
-- Even the service role can't rewrite history.
revoke update, delete, truncate on public.audit_logs from service_role;

grant select on public.permissions, public.roles, public.role_permissions to authenticated;
grant select on public.profiles, public.invitations, public.audit_logs, public.access_settings, public.privacy_requests to authenticated;
grant update (first_name, last_name, display_name, avatar) on public.profiles to authenticated;
grant select, insert, update on public.user_preferences to authenticated;

drop policy if exists permissions_read on public.permissions;
create policy permissions_read on public.permissions for select to authenticated using (true);
drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles for select to authenticated using (is_active_user());
drop policy if exists role_permissions_read on public.role_permissions;
create policy role_permissions_read on public.role_permissions for select to authenticated using (is_active_user());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or has_perm('users.view'));
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid() and is_active_user()) with check (id = auth.uid());

drop policy if exists invitations_read on public.invitations;
create policy invitations_read on public.invitations for select to authenticated using (has_perm('users.view'));
drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated using (has_perm('system.audit'));
drop policy if exists settings_read on public.access_settings;
create policy settings_read on public.access_settings for select to authenticated using (has_perm('system.settings') or has_perm('system.security'));
drop policy if exists privacy_read on public.privacy_requests;
create policy privacy_read on public.privacy_requests for select to authenticated using (user_id = auth.uid() or has_perm('users.view'));

drop policy if exists prefs_own on public.user_preferences;
create policy prefs_own on public.user_preferences for all to authenticated
  using (user_id = auth.uid() and is_active_user()) with check (user_id = auth.uid());
-- session_activity: no policies; only through the functions above.

-- Functions: nothing is callable by default; then each is opened to the role that needs it.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like '\_%' or p.proname in (
             'is_active_user','has_perm','access_token_hook','before_user_created_hook','me','public_access_config','touch_activity',
             'complete_invitation','my_sessions','revoke_my_sessions','request_privacy','cancel_privacy_request',
             'export_my_data','admin_user_stats','admin_get_user','admin_update_user','admin_change_role','admin_set_status',
             'admin_revoke_sessions','admin_check','admin_create_invitation','admin_invitation_action','invitation_failed',
             'admin_resolve_privacy','admin_save_role','admin_delete_role','admin_update_settings','login_guard','login_record',
             'access_maintenance','bootstrap_super_admin'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

grant execute on function public.public_access_config() to anon, authenticated;
grant execute on function public.is_active_user(), public.has_perm(text), public.me(), public.touch_activity(text),
  public.complete_invitation(), public.my_sessions(), public.revoke_my_sessions(uuid),
  public.request_privacy(text, text), public.cancel_privacy_request(uuid), public.export_my_data(),
  public.admin_user_stats(), public.admin_get_user(uuid), public.admin_update_user(uuid, text, text, text),
  public.admin_change_role(uuid, text), public.admin_set_status(uuid, text, text, timestamptz), public.admin_revoke_sessions(uuid),
  public.admin_check(text, uuid), public.admin_create_invitation(text, text, text, text), public.admin_invitation_action(uuid, text),
  public.admin_resolve_privacy(uuid, text, text), public.admin_save_role(text, text, text, int, text[]), public.admin_delete_role(text),
  public.admin_update_settings(jsonb)
  to authenticated;
grant execute on function public.login_guard(text), public.login_record(text, boolean, text), public.invitation_failed(uuid, text) to service_role;
-- RLS policies call these as the signed-in user.
grant execute on function public._session_ok(), public._mfa_ok(uuid, text), public._settings() to authenticated;

-- Auth hooks run as supabase_auth_admin.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.access_token_hook(jsonb), public.before_user_created_hook(jsonb) to supabase_auth_admin;

-- Daily maintenance (needs pg_cron: Supabase, Database, Extensions).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'access-maintenance';
    perform cron.schedule('access-maintenance', '11 3 * * *', 'select public.access_maintenance();');
  end if;
end $$;
