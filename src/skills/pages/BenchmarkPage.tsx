import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { t } from '../../core/i18n';
import { EmptyState } from '../../core/ui/EmptyState';
import { Choice, Switch } from '../../core/ui/controls';
import { Stepper } from '../../core/ui/Stepper';
import { toast } from '../../core/ui/toastStore';
import { momentsIn, momentsOf, motionOf, SOME_HEIGHT } from '../analysis/compare';
import type { Track } from '../analysis/track';
import { benchmarks, judgeBenchmark, pathOf, saveTrack, trackOf, videoOf, type Benchmark } from '../data';
import { w } from '../texts';
import { Card, Page, field, label, primary, secondary } from '../ui/bits';
import { FollowFlow } from '../ui/FollowFlow';
import { Replay, type ReplayHandle } from '../ui/Replay';
import { useBallSearch } from '../ui/useBallSearch';
import { useSkill, type SkillData } from '../useSkill';

const m = w.model;
type Speed = keyof typeof m.speeds;
const speedOf = (b: Benchmark): Speed => (b.slow === undefined ? '?' : String(b.slow) as Speed);
const slowOf = (s: Speed) => (s === '?' ? undefined : Number(s));

/** A video to compare with: what is known about it, who is followed in it, and its key moments. */
export function BenchmarkPage() {
  const { id = '' } = useParams();
  const b = useLiveQuery(async () => (await benchmarks.get(id)) ?? null, [id]);
  const data = useSkill(b?.key);
  const [files, setFiles] = useState<{ blob?: Blob; track?: Track }>();
  const [redo, setRedo] = useState(false);
  const ready = b?.status === 'done' && !redo;
  useEffect(() => {
    let on = true;
    void Promise.all([videoOf(id), trackOf(id)]).then(([blob, track]) => { if (on) setFiles({ blob, track }); });
    return () => { on = false; };
  }, [id, ready]);
  if (b === null || data === null && b) return <div className="pt-safe"><EmptyState page icon="search" title={t.ui.notFound} text={t.ui.notFoundText} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  if (!b || !data || !files) return null;
  return ready ? <Ready data={data} b={b} {...files} onRedo={files.blob ? () => setRedo(true) : undefined} /> : <Prepare data={data} b={b} blob={files.blob} onDone={() => setRedo(false)} />;
}

function useDelete(b: Benchmark) {
  const go = useNavigate();
  return async () => {
    await benchmarks.remove(b.id);
    toast(m.deleted, { action: { label: t.ui.undo, run: () => benchmarks.restore(b.id) } });
    go(pathOf(b.key, 'film'), { replace: true });
  };
}

interface Facts { side: 'left' | 'right'; slow?: number; heightCm?: number }
function About({ data, value, onChange }: { data: SkillData; value: Facts; onChange: (f: Partial<Facts>) => void }) {
  const { sideNames } = data.tech;
  return (
    <div className="space-y-4">
      <Choice label={m.side} value={value.side} onChange={(side) => onChange({ side })} options={[['left', sideNames.left], ['right', sideNames.right]]} />
      <div><Choice<Speed> label={m.speed} value={value.slow === undefined ? '?' : String(value.slow) as Speed} onChange={(s) => onChange({ slow: slowOf(s) })} options={(['1', '4', '8', '?'] as const).map((k) => [k, m.speeds[k]] as const)} /><p className="mt-1 text-sm text-muted">{m.speedHelp}</p></div>
      <Switch label={m.knowsHeight} help={m.heightHelp} on={value.heightCm !== undefined} onChange={(on) => onChange({ heightCm: on ? SOME_HEIGHT : undefined })} />
      {value.heightCm !== undefined && <Stepper label={m.height} value={value.heightCm} min={100} max={230} format={w.setup.cm} onChange={(heightCm) => onChange({ heightCm })} />}
    </div>
  );
}

function Name({ b }: { b: Benchmark }) {
  const [name, setName] = useState(b.name);
  const save = () => { const x = name.trim(); if (x) void benchmarks.update(b.id, { name: x }); else setName(b.name); };
  return <label className="block"><span className="mb-1 block font-semibold">{m.name}</span><input className={field} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={save} /></label>;
}

function Prepare({ data, b, blob, onDone }: { data: SkillData; b: Benchmark; blob?: Blob; onDone: () => void }) {
  const { tech } = data;
  const [facts, setFacts] = useState<Facts>({ side: b.side, slow: speedOf(b) === '?' ? undefined : b.slow, heightCm: b.heightCm });
  const [mark, setMark] = useState(b.mark);
  const [follow, setFollow] = useState<number>();
  const at = useRef(b.mark ?? 0);
  const remove = useDelete(b);
  if (follow !== undefined && blob) {
    return <FollowFlow blob={blob} tech={tech} side={facts.side} heightCm={facts.heightCm ?? SOME_HEIGHT} mark={follow} slow={facts.slow} onStep={(step) => benchmarks.update(b.id, { step })} back={() => { setMark(follow); setFollow(undefined); }} onDone={async (r) => {
      await saveTrack(b.id, r.track);
      await judgeBenchmark(tech, b, data.skill?.aim, { ...facts, mark: r.mark, fps: r.track.fps, poster: r.poster, camera: r.moving ? 'moving' : 'still', cut: r.cut, ball: undefined, step: tech.ball?.find && !r.moving && facts.slow !== undefined ? 'next' : undefined, fixed: undefined, direction: undefined });
      onDone();
    }} />;
  }
  return (
    <Page back={tech.name} backTo={pathOf(b.key, 'film')} title={m.prepare(tech.hit)} sub={m.prepareHelp}>
      {b.step === 'body' && <Card><p role="alert" className="font-bold">{w.clip.cutOff}</p><p className="text-muted">{w.clip.cutOffText}</p></Card>}
      <Name b={b} />
      {blob ? <Replay blob={blob} simple fps={b.fps} hit={mark} onTime={(x) => { at.current = x; }} /> : <p>{w.clip.noVideo}</p>}
      <About data={data} value={facts} onChange={(f) => setFacts({ ...facts, ...f })} />
      <div className="space-y-2">
        <button type="button" className={primary} disabled={!blob} onClick={() => setFollow(at.current)}>{m.next}</button>
        <button type="button" className="min-h-12 w-full font-semibold text-danger" onClick={() => void remove()}>{m.delete}</button>
      </div>
      <p className="text-sm text-muted">{m.allowed}</p>
    </Page>
  );
}

function Ready({ data, b, blob, track, onRedo }: { data: SkillData; b: Benchmark; blob?: Blob; track?: Track; onRedo?: () => void }) {
  const { tech } = data;
  const player = useRef<ReplayHandle>(null);
  const remove = useDelete(b);
  const search = useBallSearch(tech, b, blob, benchmarks, (x, ball) => judgeBenchmark(tech, x, data.skill?.aim, { step: undefined, ball }));
  const at = useMemo(() => momentsIn(b), [b]);
  const [now, setNow] = useState(at.hit);
  const [picked, setPicked] = useState('hit');
  const list = [{ id: 'hit', label: w.clip.hit }, ...momentsOf(tech)];
  const problem = b.result?.problem;
  const judge = (change: Parameters<typeof judgeBenchmark>[3]) => judgeBenchmark(tech, b, data.skill?.aim, change);
  const mine = data.clips.find((c) => c.status === 'done');
  const chosen = list.find((x) => x.id === picked)!;
  const faces = useMemo(() => b.direction ?? motionOf(tech, b, track)?.direction ?? 1, [b, tech, track]);
  return (
    <Page back={tech.name} backTo={pathOf(b.key, 'film')} title={b.name}>
      {b.cut && <p role="alert" className="rounded-2xl bg-surface p-3"><strong className="text-notice">! </strong>{m.cut} <span className="text-muted">{m.cutHelp}</span></p>}
      {problem && <Card><p role="alert" className="text-lg font-bold">{m.problem[problem][0]}</p><p className="mt-1 text-muted">{m.problem[problem][1]}</p>{onRedo && <button type="button" onClick={onRedo} className={`${secondary} mt-3`}>{m.again}</button>}</Card>}
      {mine ? <Link to={`/sports/clips/${mine.id}/compare?with=${b.id}`} className={primary}>{m.compare}</Link> : <p className="text-muted">{m.needClip}</p>}
      {search.done !== undefined && <p role="status" className="text-sm text-muted">{w.clip.ballSearch}</p>}
      {search.cut && !b.ball && blob && <p className="text-sm text-muted">{w.clip.ballCut} <button type="button" className="min-h-11 font-semibold text-accent" onClick={() => void benchmarks.update(b.id, { step: 'next' })}>{w.clip.ballSearchAgain}</button></p>}
      {(blob || track) && <section>
        <h2 className={label}>{m.moments}</h2>
        <p className="mt-1 mb-2 text-sm text-muted">{m.momentsHelp}</p>
        <Replay blob={blob} track={track} fps={b.fps} hit={at.hit} handle={player} onTime={setNow} />
        <div className="mt-3 flex flex-wrap gap-2">{list.map((x) => <button key={x.id} type="button" aria-pressed={picked === x.id} onClick={() => { setPicked(x.id); if (at[x.id] !== undefined) player.current?.go(at[x.id]); }} className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold ${picked === x.id ? 'border-accent text-accent' : 'border-line'} ${at[x.id] === undefined ? 'border-dashed' : ''}`}>{x.label}</button>)}</div>
        {at[picked] === undefined && <p className="mt-2 text-sm text-muted">{m.open}</p>}
        {(at[picked] === undefined || Math.abs(now - at[picked]) > 0.004) && <button type="button" onClick={() => void judge({ fixed: { ...b.fixed, [picked]: now / (b.slow ?? 1) } }).then(() => toast(m.moved))} className="mt-1 min-h-11 font-semibold text-accent">{m.set(chosen.label)}</button>}
      </section>}
      <Card>
        <h2 className="text-lg font-bold">{m.details}</h2>
        <div className="mt-3 space-y-4">
          <Name b={b} />
          {b.from === 'import' && <>
            <About data={data} value={b} onChange={(f) => void judge(f)} />
            <p className="text-muted">{b.camera === 'still' ? m.still : m.moving}</p>
            {b.camera !== 'still' && <Choice label={m.faces} value={faces < 0 ? 'left' : 'right'} onChange={(v) => void judge({ direction: v === 'left' ? -1 : 1 })} options={[['left', m.facesLeft], ['right', m.facesRight]]} />}
          </>}
        </div>
      </Card>
      <div className="space-y-2">
        {onRedo && !problem && <button type="button" onClick={onRedo} className={secondary}>{m.again}</button>}
        <button type="button" onClick={() => void remove()} className="min-h-12 w-full font-semibold text-danger">{m.delete}</button>
      </div>
    </Page>
  );
}
