import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../../core/ui/EmptyState';
import { Sheet } from '../../core/ui/Sheet';
import { keyOf, pathOf } from '../data';
import { w } from '../texts';
import { Page } from '../ui/bits';
import { useSkill } from '../useSkill';
import { FilmTab } from './FilmTab';
import { ProgressTab } from './ProgressTab';
import { SetupForm } from './SetupForm';
import { TestTab } from './TestTab';
import { TrainTab } from './TrainTab';

const TABS = { film: FilmTab, train: TrainTab, test: TestTab, progress: ProgressTab };
type TabKey = keyof typeof TABS;

/** One technique: film, train, test, progress. The first visit asks for what the analysis needs. */
export function HubPage() {
  const { sport = '', tech: id = '', tab } = useParams();
  const go = useNavigate();
  const [plan, setPlan] = useState(false);
  const data = useSkill(keyOf(sport, id));
  if (data === undefined) return null;
  if (!data) return <div className="pt-safe"><EmptyState page icon="search" title={w.sports.choose} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  const { tech } = data;
  const open: TabKey = tab && tab in TABS ? tab as TabKey : 'film';
  const Tab = TABS[open];
  const right = <span className="flex">{data.sport.techniques.find((t) => t.id === id && t.id.startsWith('own-')) && <Link to={`/sports/edit/${id}`} className="flex min-h-12 items-center px-2 text-sm font-semibold text-accent">{w.own.edit}</Link>}{data.skill && <button type="button" onClick={() => setPlan(true)} className="min-h-12 pl-2 text-sm font-semibold text-accent">{w.setup.change}</button>}</span>;
  return (
    <Page back={data.sport.name} backTo={`/sports/${sport}`} title={tech.name} sub={data.skill ? undefined : tech.about} right={right}>
      {!data.skill ? <SetupForm data={data} /> : <>
        <nav aria-label={tech.name} className="flex gap-1 rounded-2xl bg-surface p-1">
          {(Object.keys(TABS) as TabKey[]).map((k) => <button key={k} type="button" aria-current={k === open ? 'page' : undefined} onClick={() => go(pathOf(data.key, k), { replace: true })} className={`min-h-11 min-w-0 flex-1 rounded-xl text-[15px] font-semibold ${k === open ? 'bg-accent text-on-accent' : 'text-muted'}`}>{w.tabs[k]}</button>)}
        </nav>
        <Tab data={data} />
      </>}
      {plan && <Sheet title={w.setup.title(tech.name)} onClose={() => setPlan(false)}><div className="pb-4"><SetupForm data={data} onDone={() => setPlan(false)} /></div></Sheet>}
    </Page>
  );
}
