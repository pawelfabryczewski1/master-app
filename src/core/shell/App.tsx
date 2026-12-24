import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import { routeAllowed } from '../access/permissions';
import { useAccess, usePermissions } from '../access/session';
import { NotAllowed } from '../admin/ui';
import { AuthGate } from '../auth/AuthGate';
import { config } from '../config';
import { t } from '../i18n';
import { IntroPage } from '../intro/IntroPage';
import { useIntroOpen } from '../intro/introState';
import { launchHandle } from '../launch/prefs';
import { modules } from '../modules';
import { TodayPage } from '../today/TodayPage';
import { BigScreen } from '../tv/BigScreen';
import { MirroringHelper, PrivateScreen } from '../tv/Mirroring';
import { useMirroring } from '../tv/mirroring';
import { TvHost } from '../tv/TvHost';
import { TvNotices } from '../tv/TvNotices';
import { EmptyState } from '../ui/EmptyState';
import { Loading } from '../ui/Loading';
import { ToastHost } from '../ui/ToastHost';
import { ErrorBoundary } from './ErrorBoundary';
import { MainNav, SectionBar } from './Navigation';
import { homePath, screenTitle, sectionRoot, visibleTabs } from './nav';
import { UpdateBanner } from './UpdateBanner';

const settingsPage = () => import('../settings/SettingsPage').then((m) => ({ default: m.SettingsPage }));
const SettingsPage = lazy(settingsPage);
const AccountPage = lazy(() => import('../account/AccountPage').then((m) => ({ default: m.AccountPage })));
const UsersPage = lazy(() => import('../admin/UsersPage').then((m) => ({ default: m.UsersPage })));
const UserDetailPage = lazy(() => import('../admin/UserDetailPage').then((m) => ({ default: m.UserDetailPage })));
const RolesPage = lazy(() => import('../admin/RolesPage').then((m) => ({ default: m.RolesPage })));
const InvitationsPage = lazy(() => import('../admin/InvitationsPage').then((m) => ({ default: m.InvitationsPage })));
const AuditPage = lazy(() => import('../admin/AuditPage').then((m) => ({ default: m.AuditPage })));
const AccessSettingsPage = lazy(() => import('../admin/AccessSettingsPage').then((m) => ({ default: m.AccessSettingsPage })));

export function App() {
  const introOpen = useIntroOpen();
  const { gate, flow } = useAccess();
  const showIntro = introOpen && !flow;
  // First screen is on the page: the splash may hand over now.
  useEffect(() => { if (gate !== 'loading') launchHandle()?.ready(); }, [gate]);
  return (
    <>
      <div className="contents" inert={showIntro}><AuthGate><AppShell /></AuthGate></div>
      {/* Before the sign-in too. The app renders underneath, so it is ready the moment the intro closes. An email link goes straight to its page. */}
      {showIntro && <IntroPage signedIn={gate !== 'signedOut'} />}
    </>
  );
}

function AppShell() {
  const path = useLocation().pathname;
  const routes = modules().flatMap((m) => m.routes ?? []);
  const full = routes.some((r) => r.fullScreen && matchPath(r.path, path));
  const perms = usePermissions();
  const offline = useAccess((s) => s.offline);
  /** Account and administration need the server, so they don't exist in an app without accounts. */
  const accounts = useAccess((s) => s.gate === 'ready');
  const mirroring = useMirroring((s) => s.on);
  /** A strip above the page already cleared the notch. */
  const strip = (offline || mirroring) && !full;
  const can = (p: Parameters<typeof perms.has>[0]) => perms.has(p);
  const tabs = visibleTabs(can);
  const allowed = routeAllowed(path, can);
  const section = full ? undefined : sectionRoot(path, tabs);
  useEffect(() => { document.title = `${screenTitle(path)} · ${config().name}`; }, [path]);
  useEffect(() => {
    // Most people open it next, so it is there without a wait.
    const timer = window.setTimeout(() => { settingsPage().catch(() => undefined); }, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  // Lists and forms stay readable on wide screens; full screens and the admin tables use all of it.
  const width = full || path.startsWith('/admin') ? '' : 'mx-auto w-full max-w-5xl';
  return (
    <div className="flex h-full flex-col">
      <button type="button" onClick={() => document.getElementById('content')?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-xl focus:bg-accent focus:px-4 focus:py-3 focus:font-semibold focus:text-on-accent">{t.ui.skipToContent}</button>
      <MirroringHelper hidden={full} />
      {offline && !full && <p role="status" className={`${mirroring ? '' : 'pt-safe'} bg-surface-2 px-4 py-1 text-center text-xs text-muted`}>{t.access.offline}</p>}
      <div className={`flex min-h-0 flex-1 flex-col md:flex-row ${strip ? 'safe-done' : ''}`}>
        <main id="content" tabIndex={-1} className={`flex min-h-0 min-w-0 flex-1 flex-col ${full ? '' : 'pr-[env(safe-area-inset-right)] max-md:pl-[env(safe-area-inset-left)]'} ${width}`}>
          {section && allowed && <SectionBar tab={section} />}
          <div className={`min-h-0 flex-1 ${section ? 'safe-done' : ''}`}>
            {!allowed ? <NotAllowed /> : <ErrorBoundary resetKey={path}><Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<Navigate to={homePath(can)} replace />} />
                <Route path="/today" element={<TodayPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                {routes.map((r) => <Route key={r.path} path={r.path} element={r.private ? <PrivateScreen><r.Component /></PrivateScreen> : <r.Component />} />)}
                {accounts && <>
                  <Route path="/account" element={<PrivateScreen><AccountPage /></PrivateScreen>} />
                  <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
                  <Route path="/admin/users" element={<PrivateScreen><UsersPage /></PrivateScreen>} />
                  <Route path="/admin/users/:id" element={<PrivateScreen><UserDetailPage /></PrivateScreen>} />
                  <Route path="/admin/roles" element={<RolesPage />} />
                  <Route path="/admin/invitations" element={<PrivateScreen><InvitationsPage /></PrivateScreen>} />
                  <Route path="/admin/audit" element={<PrivateScreen><AuditPage /></PrivateScreen>} />
                  <Route path="/admin/settings" element={<AccessSettingsPage />} />
                </>}
                <Route path="*" element={<div className="pt-safe h-full overflow-y-auto"><EmptyState page icon="search" title={t.ui.notFound} text={t.ui.notFoundText} actions={[{ label: t.ui.toStart, to: '/' }]} /></div>} />
              </Routes>
            </Suspense></ErrorBoundary>}
          </div>
          {!full && <UpdateBanner />}
        </main>
        {!full && <MainNav tabs={tabs} />}
      </div>
      <ToastHost />
      {config().features.tv && <><TvNotices /><TvHost /><BigScreen /></>}
    </div>
  );
}
