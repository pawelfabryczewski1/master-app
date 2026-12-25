// What the module shows outside its own screens: Today, the Progress tab and Settings.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../core/i18n';
import { EmptyState } from '../core/ui/EmptyState';
import { Icon, type IconName } from '../core/ui/Icon';
import { ConfirmDialog } from '../core/ui/Sheet';
import { Choice } from '../core/ui/controls';
import { Stepper } from '../core/ui/Stepper';
import { toast } from '../core/ui/toastStore';
import { dropVideos, pathOf, people, person, skills, videoRoom, type ScoreView } from './data';
import { latestResult, sameDay, weekStart, type SkillState } from './plan';
import { w } from './texts';
import { Meter } from './ui/bits';
import { loadSkill } from './useSkill';

export async function states(): Promise<SkillState[]> {
  const list = await Promise.all((await skills.list()).map((s) => loadSkill(s.key)));
  // The one used last leads.
  const used = (s: SkillState) => Math.max(s.skill.createdAt, ...[s.clips, s.sessions, s.results].map((x) => x[0]?.createdAt ?? 0));
  return list.filter((x): x is SkillState & NonNullable<typeof x> => !!x?.skill).sort((a, b) => used(b) - used(a));
}
const useStates = () => useLiveQuery(states, []);

function SkillRows({ list }: { list: SkillState[] }) {
  return (
    <ul className="space-y-3">{list.map((s) => {
      const total = latestResult(s.clips)?.result?.total;
      return <li key={s.skill.key}><Link to={pathOf(s.skill.key, 'progress')} className="block rounded-2xl bg-surface p-4"><span className="flex items-baseline gap-3"><span className="min-w-0 flex-1"><span className="block font-bold break-words">{s.tech.name}</span><span className="text-sm text-muted">{s.sport.name}</span></span><span className="font-display text-2xl font-bold tabular-nums">{total ?? '–'}</span></span>{total !== undefined ? <span className="mt-2 block"><Meter score={total} /></span> : <span className="text-sm text-muted">{w.progress.noScore}</span>}</Link></li>;
    })}</ul>
  );
}

export function TodayProgress() {
  const list = useStates();
  return list?.length ? <SkillRows list={list} /> : null;
}

/** Monday to Sunday: planned days as rings, days with a session or a test filled. */
export function TodayWeek() {
  const list = useStates();
  if (!list?.length) return null;
  const monday = weekStart(Date.now());
  const done = list.flatMap((s) => [...s.sessions.filter((x) => x.status === 'done'), ...s.results].flatMap((x) => (x.finishedAt ? [x.finishedAt] : [])));
  const planned = new Set(list.flatMap((s) => s.skill.days));
  const sessions = list.flatMap((s) => s.sessions).filter((x) => x.status === 'done' && (x.finishedAt ?? 0) >= monday).length;
  return (
    <div className="rounded-2xl bg-surface p-4">
      <ol className="flex justify-between">{[1, 2, 3, 4, 5, 6, 0].map((d, i) => {
        const date = new Date(monday); date.setDate(date.getDate() + i);
        const on = done.some((x) => sameDay(x, date.getTime()));
        const today = sameDay(date.getTime(), Date.now());
        return <li key={d} className="flex flex-col items-center gap-1"><span className={`text-xs ${today ? 'font-bold text-text' : 'text-muted'}`}>{w.daysShort[d]}</span><span className={`flex size-9 items-center justify-center rounded-full ${on ? 'bg-done text-on-done' : planned.has(d) ? 'border-2 border-accent' : 'border border-line'}`}>{on && <Icon name="check" className="size-5" />}<span className="sr-only">{on ? w.today.doneTitle : planned.has(d) ? w.setup.days : ''}</span></span></li>;
      })}</ol>
      <p className="mt-3 text-sm text-muted">{w.today.week(sessions, list.reduce((n, s) => n + s.skill.days.length, 0))}</p>
    </div>
  );
}

export function TodayQuick() {
  const first = useStates()?.[0];
  if (!first) return null;
  const { key } = first.skill;
  const links: [string, string, IconName][] = [[`/sports/record/${key}`, w.today.quickFilm, 'video'], [pathOf(key, 'train'), w.today.quickTrain, 'target'], [pathOf(key, 'test'), w.today.quickTest, 'checklist']];
  return <div className="grid grid-cols-3 gap-2">{links.map(([to, name, icon]) => <Link key={to} to={to} className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl bg-surface font-semibold"><Icon name={icon} />{name}</Link>)}</div>;
}

export function ProgressPage() {
  const list = useStates();
  if (!list) return null;
  return (
    <div className="h-full overflow-y-auto px-4 pt-2 pb-8">
      {list.length ? <div className="max-w-xl space-y-6"><TodayWeek /><SkillRows list={list} /></div> : <EmptyState icon="progress" title={w.progress.empty} text={w.progress.emptyText} actions={[{ label: w.progress.choose, to: '/sports' }]} />}
    </div>
  );
}

const size = (bytes: number) => (bytes < 1e6 ? '< 1 MB' : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

export function useTrainingSummary() {
  const p = useLiveQuery(person, []);
  return p ? w.settings.summary(p.heightCm) : w.settings.none;
}
export function TrainingSettings() {
  const p = useLiveQuery(person, []);
  const room = useLiveQuery(videoRoom, []);
  const [asking, setAsking] = useState<{ days: number; of: 'clips' | 'benchmarks' }>();
  const drop = async () => { const n = await dropVideos(asking!.days, asking!.of); setAsking(undefined); toast(w.settings.dropped(n)); };
  const btn = 'min-h-12 w-full rounded-xl bg-surface-2 px-3 font-semibold';
  return (
    <div className="space-y-3 px-4">
      {p && <Stepper label={w.setup.height} value={p.heightCm} min={100} max={230} format={w.setup.cm} onChange={(heightCm) => void people.update(p.id, { heightCm })} />}
      {p && <div><Choice<ScoreView> label={w.settings.scores} value={p.scoreView ?? 'bars'} options={[['bars', w.settings.scoreViews.bars], ['shape', w.settings.scoreViews.shape]]} onChange={(scoreView) => void people.update(p.id, { scoreView })} /><p className="mt-1 text-sm text-muted">{w.settings.scoresHelp}</p></div>}
      <p className="text-sm text-muted">{room && w.settings.videos(room.count, size(room.bytes))} {w.film.private}</p>
      {!!room?.count && <><button type="button" className={btn} onClick={() => setAsking({ days: 30, of: 'clips' })}>{w.settings.drop}</button><button type="button" className={btn} onClick={() => setAsking({ days: 0, of: 'clips' })}>{w.settings.dropAll}</button></>}
      {!!room?.models && <><p className="text-sm text-muted">{w.settings.benchmarks(room.models)}</p><button type="button" className={btn} onClick={() => setAsking({ days: 0, of: 'benchmarks' })}>{w.settings.dropBenchmarks}</button></>}
      {asking !== undefined && <ConfirmDialog title={w.settings.dropTitle} body={w.settings.dropText} confirmLabel={t.ui.delete} onCancel={() => setAsking(undefined)} onConfirm={() => void drop()} />}
    </div>
  );
}
