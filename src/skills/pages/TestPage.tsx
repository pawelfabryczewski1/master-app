import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { sounds } from '../../core/cues/audio';
import { useWakeLock } from '../../core/cues/useWakeLock';
import { settings } from '../../core/data/settings';
import { t } from '../../core/i18n';
import { AirPlayButton } from '../../core/tv/AirPlayButton';
import { useTvShow } from '../../core/tv/show';
import { TvRemote, useRemote } from '../../core/tv/TvRemote';
import { EmptyState } from '../../core/ui/EmptyState';
import { Stepper } from '../../core/ui/Stepper';
import { toast } from '../../core/ui/toastStore';
import { pathOf, results, type TestResult } from '../data';
import { testScore } from '../plan';
import { w } from '../texts';
import type { SkillTest } from '../types';
import { useSkill, type SkillData } from '../useSkill';
import { primary, secondary } from '../ui/bits';
import { showScore } from './TestTab';

const r = w.test;

export function TestPage() {
  const { id = '' } = useParams();
  const row = useLiveQuery(async () => (await results.get(id)) ?? null, [id]);
  const data = useSkill(row?.key);
  const test = data?.tech.tests.find((x) => x.id === row?.test);
  if (row === null || (row && (data === null || (data && !test)))) return <div className="pt-safe"><EmptyState page icon="search" title={t.ui.notFound} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  if (!row || !data || !test) return null;
  return row.finishedAt ? <Result row={row} test={test} data={data} /> : <Run row={row} test={test} data={data} />;
}

interface Props { row: TestResult; test: SkillTest; data: SkillData }

function Run({ row, test, data }: Props) {
  const go = useNavigate();
  const { values } = row;
  const [value, setValue] = useState(values.at(-1) ?? test.start ?? 0);
  const remote = useRemote();
  useWakeLock(true);
  const add = async (v: number) => {
    const next = [...values, v];
    const over = next.length >= test.tries;
    await results.update(row.id, { values: next, ...(over && { finishedAt: Date.now() }) });
    if (settings().sound) (over ? sounds.finish : sounds.change)();
  };
  const undo = () => results.update(row.id, { values: values.slice(0, -1) });
  const count = r.try(values.length + 1, test.tries);
  const sofar = testScore(test, values);
  const buttons = test.kind === 'choice' ? test.outcomes!.map((o, i) => ({ id: String(i), label: o.label, run: () => void add(i) })) : [{ id: 'save', label: r.save, run: () => void add(value) }];
  useTvShow({ mode: 'run', title: data.tech.name, heading: test.name, label: count, value: test.kind === 'choice' ? { text: `${sofar.score}`, unit: `/ ${sofar.max}` } : { text: String(values.at(-1) ?? '–'), unit: test.unit }, steps: test.setup }, buttons);
  if (remote) return <TvRemote />;
  return (
    <div className="pt-safe pb-safe flex h-full flex-col px-4">
      <div className="flex items-center"><button type="button" onClick={() => go(pathOf(row.key, 'test'), { replace: true })} className="min-h-12 flex-1 text-left font-semibold text-accent">{r.leave}</button><AirPlayButton /></div>
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col justify-center gap-5 overflow-y-auto py-4">
        <div className="text-center"><h1 className="text-xl font-bold">{test.name}</h1><p className="font-display text-4xl font-bold" aria-live="polite">{count}</p></div>
        <ol aria-label={r.result} className="flex flex-wrap justify-center gap-2">{Array.from({ length: test.tries }, (_, i) => <li key={i} className={`flex size-11 items-center justify-center rounded-full text-sm font-bold tabular-nums ${i < values.length ? 'bg-surface-2' : 'border-2 border-dashed border-line'}`}>{i < values.length ? (test.kind === 'choice' ? test.outcomes![values[i]].points : values[i]) : ''}</li>)}</ol>
        {test.kind === 'number' && <div><Stepper label={test.unit!} value={value} step={test.step} max={test.max} onChange={setValue} format={(v) => `${v} ${test.unit}`} /><input type="range" min={0} max={test.max} step={test.step} value={value} aria-label={test.name} onChange={(e) => setValue(Number(e.target.value))} className="mt-2 h-11 w-full accent-[var(--color-accent)]" /></div>}
        <div className="space-y-2">{buttons.map((b, i) => <button key={b.id} type="button" onClick={b.run} className={`min-h-16 w-full rounded-2xl text-xl font-bold ${i === 0 ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{b.label}</button>)}</div>
        <button type="button" disabled={!values.length} onClick={() => void undo()} className="min-h-12 font-semibold text-muted disabled:opacity-40">{r.undo}</button>
      </div>
    </div>
  );
}

function Result({ row, test, data }: Props) {
  const go = useNavigate();
  const mine = testScore(test, row.values);
  const earlier = data.results.filter((v) => v.test === test.id && v.finishedAt && v.finishedAt < row.finishedAt!);
  const last = earlier[0] && testScore(test, earlier[0].values).score;
  const best = earlier.length > 0 && mine.best > Math.max(...earlier.map((v) => testScore(test, v.values).best));
  const change = last === undefined ? r.first : mine.score === last ? r.same : (mine.score > last ? r.better : r.worse)(`${Math.round(Math.abs(mine.score - last) * 10) / 10}${test.unit ? ` ${test.unit}` : ''}`);
  const back = () => go(pathOf(row.key, 'test'), { replace: true });
  const remove = async () => { await results.remove(row.id); toast(r.deleted, { action: { label: t.ui.undo, run: () => results.restore(row.id) } }); back(); };
  useTvShow({ mode: 'finished', title: data.tech.name, heading: showScore(test, row), text: change, stats: [{ label: r.best, value: `${mine.best}` }] });
  return (
    <div className="pt-safe pb-safe flex h-full flex-col justify-center gap-6 overflow-y-auto px-4 text-center">
      <div><h1 className="text-xl font-bold">{test.name}</h1><p className="mt-2 font-display text-6xl font-bold tabular-nums">{showScore(test, row)}</p>{test.kind === 'number' && <p className="mt-1 text-muted">{r.average} · {r.best} {mine.best} {test.unit}</p>}</div>
      <div>{best && <p className="text-xl font-bold text-done">{r.newBest}</p>}<p className="text-lg">{change}</p></div>
      <div className="mx-auto w-full max-w-md space-y-2"><button type="button" onClick={back} className={primary}>{r.close}</button><button type="button" onClick={() => void remove()} className={`${secondary} bg-transparent text-danger`}>{r.delete}</button></div>
    </div>
  );
}
