// Account and Administration in Settings. Not there at all in an app without accounts.
import { Link } from 'react-router-dom';
import { hasAdminAccess } from '../access/permissions';
import { leaveGuest, roleName, useAccess, usePermissions } from '../access/session';
import { Avatar, fullName } from '../admin/ui';
import { t } from '../i18n';
import { Icon } from '../ui/Icon';

export function AccountSection() {
  const gate = useAccess((s) => s.gate);
  const me = useAccess((s) => s.me);
  const perms = usePermissions();
  if (gate === 'guest') {
    return (
      <section className="mx-4 mb-3 rounded-2xl bg-surface p-4">
        <p className="text-sm text-muted">{t.access.guestBanner}</p>
        <button onClick={leaveGuest} className="mt-2 min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent">{t.access.signIn}</button>
      </section>
    );
  }
  if (gate !== 'ready' || !me) return null;
  return (
    <section className="mx-4 mb-3 overflow-hidden rounded-2xl bg-surface">
      <h2 className="sr-only">{t.access.account}</h2>
      <Link data-private to="/account" className="flex min-h-16 items-center gap-3 px-4 py-3">
        <Avatar src={me.profile.avatar} name={fullName(me.profile)} size={44} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-semibold">{fullName(me.profile)}</span>
          <span className="block truncate text-sm text-muted">{me.profile.email} · {roleName(me.role)}</span>
        </span>
        <span aria-hidden className="text-muted">›</span>
      </Link>
      {hasAdminAccess((p) => perms.has(p)) && (
        <Link to="/admin" className="flex min-h-14 items-center gap-3 border-t border-line px-4 py-2">
          <Icon name="user" className="size-6 text-muted" />
          <span className="flex-1"><span className="block font-semibold">{t.access.admin}</span><span className="block text-sm text-muted">{t.access.adminHelp}</span></span>
          <span aria-hidden className="text-muted">›</span>
        </Link>
      )}
    </section>
  );
}
