import { Link } from 'react-router-dom';
import { locale } from '../../core/i18n';
import { testScore, weekStart } from '../plan';
import { w } from '../texts';
import type { SkillData } from '../useSkill';
import { Card, Meter, label } from '../ui/bits';
import { ScoreShape } from '../ui/ScoreShape';
import { drawable } from '../ui/shape';
import { Trend } from '../ui/Trend';
import { when } from './FilmTab';
import { showScore } from './TestTab';

const r = w.progress;
const WEEKS = 8;

export function ProgressTab({ data }: { data: SkillData }) {
  const { tech, clips, sessions, results } = data;
  const scored = clips.filter((c) => c.result?.total !== undefined);
  const [last, before] = scored;
  const shape = data.person?.scoreView === 'shape' && drawable(tech.parts.length);
  const done = sessions.filter((s) => s.status === 'done');
  const tests = results.filter((x) => x.finishedAt);
  const now = weekStart(Date.now());
  const weeks = Array.from({ length: WEEKS }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - 7 * (WEEKS - 1 - i)); return d.getTime(); })
    .map((from, i, all) => ({ from, count: done.filter((s) => { const at = s.finishedAt ?? s.createdAt; return at >= from && at < (all[i + 1] ?? Infinity); }).length }));
  const most = Math.max(data.skill?.days.length ?? 0, 3, ...weeks.map((x) => x.count));
  const history = [
    ...scored.map((c) => ({ id: c.id, at: c.createdAt, what: r.clip, value: String(c.result!.total), to: `/sports/clips/${c.id}` })),
    ...done.map((s) => ({ id: s.id, at: s.finishedAt ?? s.createdAt, what: `${r.session}: ${tech.parts.find((p) => p.id === s.focus)?.name ?? ''}`, value: `${s.setsDone} ${w.session.sets.toLowerCase()}`, to: `/sports/sessions/${s.id}` })),
    ...tests.flatMap((x) => { const t = tech.tests.find((q) => q.id === x.test); return t ? [{ id: x.id, at: x.finishedAt!, what: t.name, value: showScore(t, x), to: `/sports/tests/${x.id}` }] : []; }),
  ].sort((a, b) => b.at - a.at).slice(0, 30);
  return (
    <>
      <Card>
        <h2 className="font-bold">{r.score}</h2>
        {scored.length ? <><Trend name={r.score} max={100} points={scored.map((c) => ({ at: c.createdAt, value: c.result!.total! }))} />
          <p className="text-sm text-muted">{scored.length > 1 ? `${r.change(last.result!.total! - scored.at(-1)!.result!.total!)} ${r.since}` : r.one}</p></>
          : <p className="mt-1 text-muted">{r.noScore}. {r.noScoreText}</p>}
      </Card>
      {last && <Card>
        <h2 className="font-bold">{r.parts}</h2>
        {shape && <div className="mt-3">
          <ScoreShape parts={tech.parts} scores={last.result!.parts} before={before?.result!.parts} />
          {before && <p className="mt-2 flex justify-center gap-5 text-sm text-muted">{[[w.now, 'border-solid border-accent'], [w.before, 'border-dashed border-muted']].map(([name, line]) => <span key={name} className="flex items-center gap-2"><span aria-hidden className={`w-6 border-t-2 ${line}`} />{name}</span>)}</p>}
        </div>}
        <ul className="mt-3 space-y-3">{tech.parts.filter((p) => last.result!.parts[p.id] !== undefined).map((p) => { const [n, o] = [last.result!.parts[p.id], before?.result!.parts[p.id]]; return <li key={p.id}><p className="mb-1 flex gap-2"><span className="flex-1">{p.name}</span>{o !== undefined && <span className="text-muted tabular-nums">{r.change(n - o)}</span>}<span className="w-9 text-right font-bold tabular-nums">{n}</span></p>{!shape && <Meter score={n} />}</li>; })}</ul>
      </Card>}
      {tech.tests.map((x) => { const mine = tests.filter((v) => v.test === x.id); return mine.length > 0 && <Card key={x.id}><h2 className="font-bold">{x.name}</h2><Trend name={x.name} unit={x.unit && ` ${x.unit}`} max={x.kind === 'choice' ? testScore(x, []).max : undefined} points={mine.map((v) => ({ at: v.finishedAt!, value: testScore(x, v.values).score }))} /></Card>; })}
      <Card>
        <h2 className="font-bold">{r.sessions}</h2>
        <ol className="mt-3 flex h-28 items-end gap-2">{weeks.map((x, i) => <li key={x.from} className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-label={`${r.week} ${new Date(x.from).toLocaleDateString(locale())}: ${x.count}`}><span aria-hidden className="text-sm font-semibold tabular-nums">{x.count || ''}</span><span aria-hidden className="w-full max-w-6 rounded-t bg-accent" style={{ height: `${(x.count / most) * 70}%`, minHeight: 2, opacity: x.count ? 1 : 0.35 }} /><span aria-hidden className="text-[11px] text-muted">{i === WEEKS - 1 ? '●' : new Date(x.from).getDate()}</span></li>)}</ol>
        <p className="mt-2 text-sm text-muted">{weeks.at(-1)!.count} {r.thisWeek} · {done.length} {r.total}</p>
      </Card>
      <section>
        <h2 className={label}>{r.history}</h2>
        {history.length ? <ul className="mt-2">{history.map((x) => <li key={x.id}><Link to={x.to} className="flex min-h-14 items-center gap-3 border-t border-line"><span className="min-w-0 flex-1"><span className="block font-semibold">{x.what}</span><span className="block text-sm text-muted">{when(x.at)}</span></span><span className="font-bold tabular-nums">{x.value}</span></Link></li>)}</ul> : <p className="mt-2 text-muted">{r.none}</p>}
      </section>
    </>
  );
}
