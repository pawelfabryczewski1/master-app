// Administration → User management, Roles & permissions, Invitations, Audit log, Access settings.
// Each section is shown only to users with its permission; the server checks again on every call.
import { ScrollRow } from '../ui/ScrollRow';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ADMIN_SECTIONS, type Permission } from '../access/permissions';
import { usePermissions } from '../access/session';
import { t } from '../i18n';
import { NotAllowed } from './ui';

const KEYS: Record<string, keyof typeof t.access.sections> = {
  '/admin/users': 'users', '/admin/roles': 'roles', '/admin/invitations': 'invitations', '/admin/audit': 'audit', '/admin/settings': 'settings',
};

export function AdminLayout({ need, title, subtitle, actions, children }: { need: Permission[]; title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  const perms = usePermissions();
  const navigate = useNavigate();
  if (!need.some((p) => perms.has(p))) return <NotAllowed />;
  const sections = ADMIN_SECTIONS.filter((s) => s.need.some((p) => perms.has(p)));
  return (
    <div className="h-full overflow-y-auto pb-12">
      <header className="pt-safe sticky top-0 z-20 bg-bg/95 pb-2 backdrop-blur">
        <div className="mx-auto max-w-6xl">
        <button onClick={() => navigate('/settings')} className="min-h-12 px-5 text-lg text-accent">‹ {t.nav.settings}</button>
        <div className="flex items-end gap-3 px-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold uppercase tracking-wide text-muted">{t.access.admin}</p>
            <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          {actions}
        </div>
        <nav aria-label={t.access.admin} className="mt-1"><ScrollRow className="" inner="px-5">
          {sections.map((s) => (
            <NavLink key={s.path} to={s.path} className={({ isActive }) => `flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${isActive ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>
              {t.access.sections[KEYS[s.path]]}
            </NavLink>
          ))}
        </ScrollRow></nav>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 pt-3">{children}</div>
    </div>
  );
}
