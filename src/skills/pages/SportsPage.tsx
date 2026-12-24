import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../core/ui/EmptyState';
import { Icon } from '../../core/ui/Icon';
import { allSports, clips, keyOf, newest, pathOf, skills } from '../data';
import { latestResult } from '../plan';
import { w } from '../texts';
import { Page, secondary } from '../ui/bits';

const useAll = () => useLiveQuery(async () => ({ sports: await allSports(), mine: await skills.list(), clips: newest(await clips.list()) }), []);

/** First step of the way: the sport. */
export function SportsPage() {
  const all = useAll();
  if (!all) return null;
  return (
    <div className="h-full overflow-y-auto px-4 pt-2 pb-8">
      <ul className="grid max-w-3xl gap-3 sm:grid-cols-2">
        {all.sports.map((s) => {
          const mine = s.techniques.some((t) => all.mine.some((m) => m.key === keyOf(s.id, t.id)));
          return (
            <li key={s.id}>
              <Link to={`/sports/${s.id}`} className="flex min-h-24 items-center gap-4 rounded-3xl bg-surface p-4">
                <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Icon name={s.icon} className="size-7" /></span>
                <span className="min-w-0 flex-1"><span className="block text-xl font-bold break-words">{s.name}</span><span className="block text-muted">{w.sports.techniques(s.techniques.length)}{mine && ` · ${w.sports.training}`}</span></span>
                <span aria-hidden className="text-2xl text-muted">›</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to="/sports/new" className="mt-4 flex max-w-3xl items-center gap-4 rounded-3xl border border-line p-4">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-3xl">+</span>
        <span><span className="block font-bold">{w.sports.add}</span><span className="block text-sm text-muted">{w.sports.addHelp}</span></span>
      </Link>
    </div>
  );
}

/** Second step: the technique. */
export function SportPage() {
  const { sport: id } = useParams();
  const all = useAll();
  if (!all) return null;
  const sport = all.sports.find((s) => s.id === id);
  if (!sport) return <div className="pt-safe"><EmptyState page icon="search" title={w.sports.choose} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  return (
    <Page back={w.tab.sports} backTo="/sports" title={sport.name} sub={w.sports.choose}>
      <ul className="space-y-3">
        {sport.techniques.map((t) => {
          const key = keyOf(sport.id, t.id);
          const last = latestResult(all.clips.filter((c) => c.key === key))?.result?.total;
          return (
            <li key={t.id}>
              <Link to={pathOf(key)} className="flex items-center gap-3 rounded-3xl bg-surface p-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold break-words">{t.name}</span>
                  <span className="mt-1 block text-muted">{t.about}</span>
                  <span className="mt-2 block text-sm font-semibold">{last !== undefined ? w.sports.last(last) : all.mine.some((m) => m.key === key) ? w.sports.training : w.sports.notStarted}<span className="font-normal text-muted"> · {t.motion ? w.sports.auto : w.sports.self}</span></span>
                </span>
                <span aria-hidden className="text-2xl text-muted">›</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to={`/sports/new?sport=${encodeURIComponent(sport.name)}`} className={secondary}>{w.sports.add}</Link>
    </Page>
  );
}
