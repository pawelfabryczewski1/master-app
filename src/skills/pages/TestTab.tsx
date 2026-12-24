import { useNavigate } from 'react-router-dom';
import { results, type TestResult } from '../data';
import { testScore } from '../plan';
import { w } from '../texts';
import type { SkillTest } from '../types';
import type { SkillData } from '../useSkill';
import { Card, Steps, secondary } from '../ui/bits';
import { Trend } from '../ui/Trend';

const r = w.test;
export const showScore = (x: SkillTest, v: TestResult) => { const s = testScore(x, v.values); return x.kind === 'number' ? `${s.score} ${x.unit}` : `${s.score} / ${s.max}`; };

export function TestTab({ data }: { data: SkillData }) {
  const go = useNavigate();
  const start = async (x: SkillTest) => {
    const open = data.results.find((v) => v.test === x.id && !v.finishedAt);
    go(`/sports/tests/${(open ?? await results.create({ key: data.key, test: x.id, values: [] })).id}`);
  };
  return (
    <>
      <p className="text-muted">{r.intro}</p>
      {data.tech.tests.map((x) => {
        const done = data.results.filter((v) => v.test === x.id && v.finishedAt);
        const best = done.length ? Math.max(...done.map((v) => testScore(x, v.values).best)) : undefined;
        const open = data.results.some((v) => v.test === x.id && !v.finishedAt && v.values.length);
        return (
          <Card key={x.id}>
            <h2 className="text-xl font-bold">{x.name}</h2>
            <p className="text-muted">{x.about} {r.tries(x.tries)}.</p>
            {done.length ? <dl className="mt-3 flex gap-6"><div><dt className="text-sm text-muted">{r.last}{x.kind === 'number' && ` (${r.average.toLowerCase()})`}</dt><dd className="text-xl font-bold tabular-nums">{showScore(x, done[0])}</dd></div><div><dt className="text-sm text-muted">{r.best}</dt><dd className="text-xl font-bold tabular-nums">{best} {x.unit}</dd></div></dl> : <p className="mt-3 text-sm text-muted">{r.never}</p>}
            {done.length > 1 && <div className="mt-3"><Trend name={x.name} unit={x.unit && ` ${x.unit}`} max={x.kind === 'choice' ? testScore(x, []).max : undefined} points={done.map((v) => ({ at: v.finishedAt!, value: testScore(x, v.values).score }))} /></div>}
            <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">{r.setup}</summary><Steps list={x.setup} /></details>
            <button type="button" onClick={() => void start(x)} className={`${secondary} mt-3`}>{open ? r.goOn : r.start}</button>
          </Card>
        );
      })}
    </>
  );
}
