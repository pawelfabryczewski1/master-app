import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTvShow } from '../../core/tv/show';
import { EmptyState } from '../../core/ui/EmptyState';
import { Icon } from '../../core/ui/Icon';
import { Choice, Switch } from '../../core/ui/controls';
import { anchors, compare, compareAngles, lineUp, momentsIn, momentsOf, motionOf, overlay, realTime, type Comparison, type Difference } from '../analysis/compare';
import type { Motion } from '../analysis/motion';
import type { Track } from '../analysis/track';
import { clips, judgeBenchmark, pathOf, rejudge, trackOf, videoOf, type Benchmark, type Clip } from '../data';
import { own, ownId } from '../own';
import { w } from '../texts';
import type { Technique } from '../types';
import { Card, Page, field, label, secondary } from '../ui/bits';
import { format } from '../ui/format';
import { drawLines, Replay, type ReplayHandle } from '../ui/Replay';
import { useSkill, type SkillData } from '../useSkill';
import { when } from './FilmTab';

const p = w.compare;
type Other = Clip | Benchmark;
const isBenchmark = (x: Other): x is Benchmark => 'camera' in x;
const nameOf = (x: Other) => (isBenchmark(x) ? x.name : when(x.createdAt));
interface Files { blob?: Blob; track?: Track }

function useFiles(id: string | undefined): Files | undefined {
  const [files, setFiles] = useState<Files & { id: string }>();
  useEffect(() => {
    if (!id) return;
    let on = true;
    void Promise.all([videoOf(id), trackOf(id)]).then(([blob, track]) => { if (on) setFiles({ id, blob, track }); });
    return () => { on = false; };
  }, [id]);
  return files?.id === id ? files : undefined;
}

/** A clip next to a benchmark or another clip: one slider moves both. */
export function ComparePage() {
  const { id = '' } = useParams();
  const [query, setQuery] = useSearchParams();
  const clip = useLiveQuery(() => clips.get(id), [id]);
  const data = useSkill(clip?.key);
  if (!clip || !data) return null;
  const mine = data.clips.filter((c) => c.id !== id && c.status === 'done');
  const models = data.benchmarks.filter((b) => b.status === 'done');
  const wanted = query.get('with');
  const other: Other | undefined = [...models, ...mine].find((c) => c.id === wanted) ?? mine.find((c) => c.createdAt < clip.createdAt) ?? mine[0] ?? models[0];
  return (
    <Page back={when(clip.createdAt)} backTo={`/sports/clips/${id}`} title={p.title}>
      {!other ? <EmptyState icon="video" title={p.need} text={p.needText} /> : <>
        <label className="block"><span className="mb-1 block font-semibold">{p.with}</span><select className={field} value={other.id} onChange={(e) => setQuery({ with: e.target.value }, { replace: true })}>
          {models.length > 0 && <optgroup label={w.model.list}>{models.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>}
          {mine.length > 0 && <optgroup label={p.yours}>{mine.map((c) => <option key={c.id} value={c.id}>{when(c.createdAt)}{c.result?.total !== undefined ? ` · ${c.result.total}` : ''}</option>)}</optgroup>}
        </select></label>
        <Pair key={other.id} data={data} clip={clip} other={other} />
      </>}
    </Page>
  );
}

type View = 'side' | 'top' | 'lines';

function Pair({ data, clip, other }: { data: SkillData; clip: Clip; other: Other }) {
  const { tech } = data;
  const [a, b] = [useFiles(clip.id), useFiles(other.id)];
  const model = isBenchmark(other);
  const [view, setView] = useState<View>('side');
  const [real, setReal] = useState(false);
  const [flip, setFlip] = useState<boolean>();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [one, two] = [useRef<ReplayHandle>(null), useRef<ReplayHandle>(null)];
  const [you, them] = [useMemo(() => motionOf(tech, clip, a?.track), [tech, clip, a]), useMemo(() => motionOf(tech, other, b?.track), [tech, other, b])];
  const [mine, theirs] = [useMemo(() => momentsIn(clip), [clip]), useMemo(() => momentsIn(other), [other])];
  const shared = useMemo(() => anchors(mine, theirs), [mine, theirs]);
  const known = other.slow !== undefined;
  const pair = useCallback((x: number) => (real && other.slow ? realTime(mine.hit, theirs.hit, x, clip.slow, other.slow) : lineUp(shared, x, clip.slow, other.slow)), [real, mine, theirs, shared, clip.slow, other.slow]);
  // In real seconds of the clip, from the hit.
  const inClip = (x: number) => mine.hit + x * clip.slow;
  const [from, to] = [Math.min(-tech.film.before, ...shared.map((s) => (s.a - mine.hit) / clip.slow)), Math.max(tech.film.after, ...shared.map((s) => (s.a - mine.hit) / clip.slow))];
  const auto = !!you && !!them && you.direction !== them.direction;
  const mirror = flip ?? auto;

  const move = (x: number, how = pair) => { setT(x); one.current?.go(inClip(x)); two.current?.go(how(inClip(x))); };
  const go = (x: number) => { setPlaying(false); move(x); };
  const step = useRef((_dt: number) => {});
  useEffect(() => { step.current = (dt) => { const x = t + dt * 0.25; move(x > to ? from : x); }; });
  useEffect(() => {
    if (!playing) return;
    let id = 0; let before = performance.now();
    const tick = (now: number) => { step.current((now - before) / 1000); before = now; id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);
  // The new pictures start at the hit.
  const show = (v: View) => { setPlaying(false); setT(0); setView(v); };
  const labels: Record<string, string> = Object.fromEntries([['hit', w.clip.hit], ...momentsOf(tech).map((m) => [m.id, m.label])]);

  const over = useCallback((g: CanvasRenderingContext2D, x: number, scale: number) => {
    if (!you || !them) return;
    const points = overlay(you, x / clip.slow, them, pair(x) / (other.slow ?? 1), mirror).map((q) => ({ x: q.x * scale, y: q.y * scale, v: q.v }));
    drawLines(g, points, Math.max(2, Math.min(g.canvas.width, g.canvas.height) / 130), 'info');
  }, [you, them, clip.slow, other.slow, pair, mirror]);

  const result = useMemo<Comparison | undefined>(() => {
    if (!model || !a || !b) return undefined;
    return tech.motion ? compare(tech, clip, other, clip.aim) : compareAngles(tech, { ...clip, motion: you }, { ...other, motion: them }, p.joints, w.clip.hit);
  }, [model, tech, clip, other, a, b, you, them]);
  const first = result?.top[0];
  useTvShow(model && result && !result.hidden ? {
    mode: 'finished', title: tech.name, above: p.bench, heading: nameOf(other), text: first ? `${first.label}. ${first.advice ?? ''}`.trim() : p.none,
    stats: first ? [{ label: p.you, value: format(first.you, first.unit) }, { label: p.model, value: format(first.model, first.unit) }] : [],
  } : undefined);

  if (!a || !b) return null;
  const lines = !!you && !!them;
  const tall = [a, b].every((f) => f.track && f.track.height > f.track.width);
  const names = <p className="flex flex-wrap gap-x-4 text-sm font-semibold"><Key color="accent">{p.you}</Key><Key color="info">{nameOf(other)}</Key></p>;
  return (
    <>
      <Choice<View> label={p.view} value={view} onChange={show} options={(['side', 'top', 'lines'] as const).map((k) => [k, p.views[k]] as const)} />
      <section>
        {view === 'side' ? (
          <div className={`grid gap-3 ${tall ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
            <div className="min-w-0"><h2 className="mb-1 text-sm font-semibold break-words"><Key color="accent">{model ? p.you : p.now}</Key></h2><Replay {...a} bare hit={mine.hit} handle={one} /></div>
            <div className="min-w-0"><h2 className="mb-1 text-sm font-semibold break-words"><Key color="info">{nameOf(other)}</Key></h2><Replay {...b} bare hit={theirs.hit} handle={two} mirror={mirror} color="info" /></div>
          </div>
        ) : !lines ? <p>{p.noLines}</p> : <>{names}<div className="mt-1">{view === 'top' ? <Replay {...a} bare hit={mine.hit} handle={one} over={over} /> : <Lines you={you} t={inClip(t) / clip.slow} over={over} at={inClip(t)} />}</div></>}
        <div className="sticky bottom-0 z-10 bg-bg py-2">
          <div className="flex items-center gap-2">
            <button type="button" aria-label={playing ? w.clip.pause : w.clip.play} onClick={() => setPlaying(!playing)} className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2">{playing ? <span aria-hidden className="flex gap-1.5"><i className="h-5 w-1.5 rounded bg-current" /><i className="h-5 w-1.5 rounded bg-current" /></span> : <Icon name="play" />}</button>
            <input type="range" min={from} max={to} step={0.01} value={t} onChange={(e) => go(Number(e.target.value))} aria-label={w.clip.position} aria-valuetext={w.clip.seconds(t.toFixed(2))} className="h-11 min-w-0 flex-1 accent-[var(--color-accent)]" />
          </div>
          <p className="text-center text-sm text-muted tabular-nums">{w.clip.seconds(t.toFixed(2))}</p>
        </div>
        {shared.length > 1 && <div className="flex flex-wrap gap-2">{shared.map((s) => <button key={s.id} type="button" onClick={() => go((s.a - mine.hit) / clip.slow)} className="min-h-11 rounded-full border border-line px-4 text-[15px] font-semibold">{labels[s.id] ?? s.id}</button>)}</div>}
        <p className="mt-2 text-sm text-muted">{shared.length > 1 && !real ? p.lined : p.synced}</p>
        {known && shared.length > 1 && <Switch label={p.real} help={p.realHelp} on={real} onChange={(on) => { setPlaying(false); setT(0); setReal(on); one.current?.go(mine.hit); two.current?.go(theirs.hit); }} />}
        <Switch label={p.mirror} on={mirror} onChange={setFlip} />
        {model && <p className="mt-2 text-sm text-muted">{p.safe}</p>}
      </section>
      {!tech.motion && <Moments tech={tech} clip={clip} other={other} a={a} b={b} aim={clip.aim} />}
      {result && <Differences tech={tech} link={(part) => `${pathOf(clip.key, 'train')}?part=${part}`} result={result} />}
      {!model && <table className="w-full">
        <thead><tr className="text-left text-sm text-muted"><th className="py-2 font-semibold">{p.part}</th><th className="font-semibold">{p.before}</th><th className="font-semibold">{p.now}</th><th className="font-semibold">{p.difference}</th></tr></thead>
        <tbody className="tabular-nums">{tech.parts.map((x) => { const [n, o] = [clip.result?.parts[x.id], other.result?.parts[x.id]]; return <tr key={x.id} className="border-t border-line"><td className="py-2.5 font-semibold">{x.name}</td><td>{o ?? '–'}</td><td>{n ?? '–'}</td><td>{n !== undefined && o !== undefined ? w.progress.change(n - o) : '–'}</td></tr>; })}</tbody>
      </table>}
    </>
  );
}

const Key = ({ color, children }: { color: 'accent' | 'info'; children: string }) => <span className="inline-flex min-w-0 items-center gap-1.5"><span aria-hidden className="h-1.5 w-4 shrink-0 rounded-full" style={{ background: `var(--color-${color})` }} />{children}</span>;

const SIZE = 720;
/** Both bodies without the videos, the hips always in the middle. */
function Lines({ you, t, at, over }: { you: Motion; /** Real seconds. */ t: number; /** Seconds of the clip. */ at: number; over: (g: CanvasRenderingContext2D, x: number, scale: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!;
    const pose = you.pose(t);
    const scale = SIZE / (you.tall * 1.6);
    const hip = { x: ((pose[7].x + pose[8].x) / 2) * scale, y: ((pose[7].y + pose[8].y) / 2) * scale };
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.translate(SIZE / 2 - hip.x, SIZE / 2 - hip.y);
    drawLines(g, pose.map((q) => ({ x: q.x * scale, y: q.y * scale, v: q.v })), SIZE / 130, 'accent');
    over(g, at, scale);
    g.restore();
  }, [you, t, at, over]);
  return <canvas ref={canvas} width={SIZE} height={SIZE} role="img" aria-label={p.views.lines} className="mx-auto aspect-square w-full max-w-[calc(var(--page-h)*.5)] rounded-2xl bg-surface-2" />;
}

const TAG: Record<Difference['kind'], string> = { work: 'var(--color-notice)', style: 'var(--color-done)', notModel: 'var(--color-muted)', angle: 'var(--color-info)' };
function Row({ d }: { d: Difference }) {
  return (
    <>
      <p className="font-semibold break-words">{d.label}</p>
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted"><span aria-hidden className="size-2.5 rounded-full" style={{ background: TAG[d.kind] }} />{p.kind[d.kind]} · {p.size[d.size]}</p>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">{[[p.you, format(d.you, d.unit)], [p.model, format(d.model, d.unit)], ...(d.good ? [[p.good, `${format(d.good[0], d.unit, '')} – ${format(d.good[1], d.unit, '')}`]] : [])].map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-sm text-muted">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>)}</dl>
    </>
  );
}

function Differences({ tech, result, link }: { tech: Technique; result: Comparison; link: (part: string) => string }) {
  if (result.hidden) return <p role="note" className="rounded-2xl bg-surface p-4">{p.hidden[result.hidden]}</p>;
  return (
    <>
      <section>
        <h2 className={label}>{p.top}</h2>
        {!tech.motion && <p className="mt-1 text-sm text-muted">{p.angles}</p>}
        {!result.top.length ? <p className="mt-2">{p.none}</p> : <div className="mt-2 space-y-3">{result.top.map((d) => {
          const part = tech.parts.find((x) => x.id === d.part);
          return <Card key={d.id}>{part && <p className={label}>{part.name}</p>}<Row d={d} />{d.advice && <p className="mt-2">{d.advice}</p>}{part && <Link to={link(part.id)} className={`${secondary} mt-3`}>{p.train(part.name)}</Link>}</Card>;
        })}</div>}
      </section>
      <details className="rounded-3xl bg-surface p-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">{p.all}</summary>
        <ul>{result.all.map((d) => <li key={d.id} className="border-t border-line py-3"><Row d={d} /></li>)}
          {result.left.map((x) => <li key={x.id} className="border-t border-line py-3 text-sm text-muted"><span className="font-semibold text-text">{x.label}</span><br />{p.cant}. {x.who === 'you' ? p.inYours : p.inTheirs}: {p.why[x.why]}.</li>)}</ul>
      </details>
    </>
  );
}

const MOMENTS = 4;
/** Techniques people added themselves: they name the moments and mark them in both videos. */
function Moments({ tech, clip, other, a, b, aim }: { tech: Technique; clip: Clip; other: Other; a: Files; b: Files; aim?: string }) {
  const row = useLiveQuery(async () => (await own.list()).find((x) => ownId(x) === tech.id), [tech.id]);
  const [name, setName] = useState('');
  const [which, setWhich] = useState<'you' | 'other'>('you');
  const at = useRef(0);
  if (!row) return null;
  const list = row.moments ?? [];
  const add = () => {
    const label_ = name.trim();
    if (!label_) return;
    const free = Array.from({ length: MOMENTS + 1 }, (_, i) => `m${i + 1}`).find((id) => !list.some((m) => m.id === id))!;
    setName('');
    void own.update(row.id, { moments: [...list, { id: free, label: label_ }] });
  };
  const target = which === 'you' ? clip : other;
  const files = which === 'you' ? a : b;
  const set = (id: string) => {
    const fixed = { ...target.fixed, [id]: at.current / (target.slow ?? 1) };
    void (isBenchmark(target) ? judgeBenchmark(tech, target, aim, { fixed }) : rejudge(tech, target, { fixed }));
  };
  // A new moment can get the number of one that was removed, so its old marks go too.
  const drop = async (id: string) => {
    await own.update(row.id, { moments: list.filter((m) => m.id !== id) });
    for (const x of [clip, other]) {
      const { [id]: _gone, ...fixed } = x.fixed ?? {};
      await (isBenchmark(x) ? judgeBenchmark(tech, x, aim, { fixed }) : rejudge(tech, x, { fixed }));
    }
  };
  const both = (id: string) => clip.fixed?.[id] !== undefined && other.fixed?.[id] !== undefined;
  return (
    <details className="rounded-3xl bg-surface p-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-bold">{p.moments}</summary>
      <p className="text-sm text-muted">{p.momentsHelp}</p>
      <ul className="mt-2">{list.map((m) => <li key={m.id} className="flex items-center gap-2 border-t border-line"><span className="min-w-0 flex-1 py-2"><span className="block font-semibold break-words">{m.label}</span><span className="text-sm text-muted">{both(m.id) ? p.marked : p.half}</span></span><button type="button" aria-label={p.removeMoment(m.label)} onClick={() => void drop(m.id)} className="size-12 shrink-0 text-xl text-muted">✕</button></li>)}</ul>
      {list.length < MOMENTS && <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}><input className={field} value={name} maxLength={30} aria-label={p.moments} placeholder={p.momentHint} onChange={(e) => setName(e.target.value)} /><button className="min-h-12 shrink-0 rounded-xl bg-surface-2 px-4 font-semibold">{p.addMoment}</button></form>}
      {list.length > 0 && <div className="mt-4 space-y-3">
        <Choice label={p.markIn} value={which} onChange={setWhich} options={[['you', p.you], ['other', nameOf(other)]]} />
        <Replay key={which} {...files} simple fps={target.fps} hit={momentsIn(target).hit} onTime={(x) => { at.current = x; }} />
        <div className="flex flex-wrap gap-2">{list.map((m) => <button key={m.id} type="button" onClick={() => set(m.id)} className="min-h-11 rounded-full border border-line px-4 text-[15px] font-semibold">{p.set(m.label)}</button>)}</div>
      </div>}
    </details>
  );
}
