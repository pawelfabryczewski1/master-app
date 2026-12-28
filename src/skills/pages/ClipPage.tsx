import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { t } from '../../core/i18n';
import { EmptyState } from '../../core/ui/EmptyState';
import { Choice } from '../../core/ui/controls';
import { toast } from '../../core/ui/toastStore';
import { useTvShow } from '../../core/tv/show';
import { clips, pathOf, rejudge, saveTrack, trackOf, videoOf, type Clip } from '../data';
import type { Answer, BallMarks, CheckResult } from '../analysis/score';
import { locateHit } from '../analysis/locate';
import type { Vec } from '../analysis/motion';
import { point, pointOf, type Track } from '../analysis/track';
import { w } from '../texts';
import type { Technique } from '../types';
import { BigScore, Card, LevelTag, Meter, Page, Ring, label, primary, secondary } from '../ui/bits';
import { drawBody, Replay, type ReplayHandle, type Spot } from '../ui/Replay';
import { ScoreShape } from '../ui/ScoreShape';
import { drawable } from '../ui/shape';
import { useSkill, type SkillData } from '../useSkill';
import { when } from './FilmTab';

const c = w.clip;

export function ClipPage() {
  const { id = '' } = useParams();
  const clip = useLiveQuery(async () => (await clips.get(id)) ?? null, [id]);
  const data = useSkill(clip?.key);
  // Once per clip: both are large.
  const [files, setFiles] = useState<{ blob?: Blob; track?: Track }>();
  const [redo, setRedo] = useState(false);
  const judged = clip?.status === 'done' && !redo;
  useEffect(() => {
    let on = true;
    void Promise.all([videoOf(id), trackOf(id)]).then(([blob, track]) => { if (on) setFiles({ blob, track }); });
    return () => { on = false; };
  }, [id, judged]);
  if (clip === null || data === null && clip) return <div className="pt-safe"><EmptyState page icon="search" title={t.ui.notFound} text={t.ui.notFoundText} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  if (!clip || !data || !files) return null;
  return judged ? <Report data={data} clip={clip} {...files} onRedo={files.blob ? () => setRedo(true) : undefined} />
    : <Prepare data={data} clip={clip} blob={files.blob} onDone={() => setRedo(false)} />;
}

function useDelete(clip: Clip) {
  const go = useNavigate();
  return async () => {
    await clips.remove(clip.id);
    toast(c.deleted, { action: { label: t.ui.undo, run: () => clips.restore(clip.id) } });
    go(pathOf(clip.key, 'film'), { replace: true });
  };
}

/** Finding the hit, then following the body. */
function Prepare({ data, clip, blob, onDone }: { data: SkillData; clip: Clip; blob?: Blob; onDone: () => void }) {
  const { tech } = data;
  const mark = useRef(clip.mark ?? 0);
  const [slow, setSlow] = useState(String(clip.slow));
  const [state, setState] = useState<'mark' | 'loading' | 'working' | 'failed'>('mark');
  const [error, setError] = useState<{ load: boolean; text: string }>();
  const [done, setDone] = useState(0);
  const picture = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController>(undefined);
  const remove = useDelete(clip);
  useEffect(() => () => stop.current?.abort(), []);

  const [cut, setCut] = useState(clip.step === 'body');

  const run = async () => {
    if (!blob) return;
    setCut(false);
    const control = stop.current = new AbortController();
    setState('loading'); setDone(0);
    try {
      await clips.update(clip.id, { step: 'body' });
      const { trackClip } = await import('../analysis/track.browser');
      const { track, poster, mark: hit } = await trackClip(blob, {
        mark: mark.current, ...tech.film, slow: Number(slow), signal: control.signal,
        locate: (all, near) => locateHit(tech, all, { mark: near, slow: Number(slow), side: clip.side, heightCm: clip.heightCm }),
        onStart: () => setState('working'),
        onFrame: (from, points, share) => {
          setDone(share);
          const to = picture.current;
          if (!to) return;
          if (to.width !== from.width) { to.width = from.width; to.height = from.height; }
          const g = to.getContext('2d')!;
          g.drawImage(from, 0, 0);
          if (points) drawBody(g, points, to.width, to.height);
        },
      });
      await saveTrack(clip.id, track);
      // The score comes first. The ball is looked for after that, so nothing is lost if the phone stops there.
      await rejudge(tech, clip, { mark: hit, slow: Number(slow), fps: track.fps, poster, fixed: undefined, ball: undefined, step: tech.ball?.find ? 'next' : undefined });
      onDone();
    } catch (e) {
      void clips.update(clip.id, { step: undefined });
      if (control.signal.aborted) return setState('mark');
      console.error(e);
      setError({ load: e instanceof Error && e.name === 'LoadError', text: String(e).slice(0, 200) });
      setState('failed');
    }
  };
  const self = async () => { await rejudge(tech, clip, { mark: mark.current, slow: Number(slow), step: undefined }); onDone(); };

  const busy = state === 'loading' || state === 'working';
  return (
    <Page back={tech.name} backTo={pathOf(clip.key, 'film')} title={busy ? (state === 'loading' ? c.loading : c.working) : c.prepare(tech.hit)} sub={busy ? undefined : tech.motion?.hitBy === 'mark' ? c.prepareExact : c.prepareHelp}>
      {busy ? <>
        <canvas ref={picture} className={`mx-auto max-h-[55dvh] max-w-full rounded-2xl bg-surface-2 ${state === 'loading' ? 'hidden' : ''}`} />
        <div role="progressbar" aria-label={c.working} aria-valuenow={Math.round(done * 100)} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${done * 100}%` }} /></div>
        <button type="button" className={secondary} onClick={() => stop.current?.abort()}>{c.cancel}</button>
      </> : <>
        {state === 'failed' && <Card><p role="alert" className="font-bold">{error?.load ? c.failed : c.broken}</p><p className="text-muted">{error?.load ? c.failedText : c.brokenText}</p>{error && <p className="mt-2 break-words text-sm text-muted">{c.detail(error.text)}</p>}</Card>}
        {cut && <Card><p role="alert" className="font-bold">{c.cutOff}</p><p className="text-muted">{c.cutOffText}</p></Card>}
        {blob ? <Replay blob={blob} simple fps={clip.fps} hit={clip.mark} onTime={(x) => { mark.current = x; }} /> : <p>{c.noVideo}</p>}
        <div><Choice label={c.speed} value={slow} onChange={setSlow} options={[['1', c.speeds[0]], ['4', c.speeds[1]], ['8', c.speeds[2]]]} /><p className="mt-1 text-sm text-muted">{c.speedHelp}</p></div>
        <div className="space-y-2">
          <button type="button" className={primary} disabled={!blob} onClick={() => void run()}>{state === 'failed' ? c.again : c.analyse}</button>
          <button type="button" className={secondary} onClick={() => void self()}>{c.self}</button>
          <button type="button" className="min-h-12 w-full font-semibold text-danger" onClick={() => void remove()}>{c.delete}</button>
        </div>
      </>}
    </Page>
  );
}

const ANSWERS: Answer[] = ['yes', 'partly', 'no'];
const format = (v: number, unit: string) => (unit === 'm/s' ? `${Math.round(v * 3.6)} km/h` : unit === 's' ? `${v.toFixed(2)} s` : unit === '°' ? `${Math.round(v)}°` : unit === '% of height' ? `${Math.round(v)} % of your height` : `${Math.round(v)} ${unit}`);
const words = (tech: Technique, x: CheckResult): string | undefined => {
  const m = tech.motion?.measures.find((q) => q.id === x.id);
  return m ? m[x.side] : x.score < 100 ? tech.questions.find((q) => q.id === x.id)?.fix : undefined;
};

/** Looks for the ball after the body has been judged, then judges again. */
function useBallSearch(tech: Technique, clip: Clip, blob?: Blob) {
  const waiting = clip.step === 'next' && !!blob;
  const running = useRef(false);
  const stop = useRef<AbortController>(undefined);
  const [done, setDone] = useState<number>();
  useEffect(() => {
    if (!waiting || running.current) return;
    const control = new AbortController();
    running.current = true;
    void (async () => {
      let ball: BallMarks | undefined;
      try {
        // Lets the score appear first.
        await new Promise((r) => { setTimeout(r, 400); });
        control.signal.throwIfAborted();
        const track = await trackOf(clip.id);
        setDone(0);
        await clips.update(clip.id, { step: 'ball' });
        const { findBall } = await import('../analysis/ball.browser');
        if (track) ball = await findBall(blob, tech, track, { mark: clip.mark ?? 0, slow: clip.slow, side: clip.side, heightCm: clip.heightCm, signal: control.signal, onStep: setDone });
      } catch (e) { if (!control.signal.aborted) console.error(e); }
      running.current = false;
      // Left the page: go on next time.
      if (control.signal.aborted) return clips.update(clip.id, { step: 'next' });
      // The person may have answered or marked something in the meantime.
      const now = await clips.get(clip.id);
      if (now) await rejudge(tech, now, { step: undefined, ball: now.ball ?? ball });
      setDone(undefined);
    })();
    stop.current = control;
  }, [waiting, blob, clip, tech]);
  useEffect(() => () => stop.current?.abort(), []);
  return { done, cut: clip.step === 'ball' && done === undefined };
}

function Report({ data, clip, blob, track, onRedo }: { data: SkillData; clip: Clip; blob?: Blob; track?: Track; onRedo?: () => void }) {
  const { tech } = data;
  const a = clip.result!;
  const player = useRef<ReplayHandle>(null);
  const replay = useRef<HTMLDivElement>(null);
  const remove = useDelete(clip);
  const search = useBallSearch(tech, clip, blob);
  const [now, setNow] = useState(clip.mark ?? 0);
  const [marking, setMarking] = useState<'rest' | 'a' | 'b'>();
  const [draft, setDraft] = useState<BallMarks>({});
  const [guess, setGuess] = useState<Vec>({ x: 0.5, y: 0.5 });
  const others = data.clips.filter((x) => x.id !== clip.id && x.status === 'done');
  const focus = tech.parts.find((p) => p.id === a.focus);
  const worst = a.checks.filter((x) => x.part === a.focus).sort((x, y) => x.score - y.score)[0];
  const shape = data.person?.scoreView === 'shape' && drawable(tech.parts.length);
  const strong = a.focus !== undefined && a.parts[a.focus] >= 85;
  const moments = useMemo(() => [{ id: 'hit', label: c.hit }, ...(tech.motion?.moments ?? [])].filter((m) => a.moments[m.id] !== undefined).sort((x, y) => a.moments[x.id] - a.moments[y.id]), [a, tech]);
  const [picked, setPicked] = useState('hit');
  const hit = a.moments.hit === undefined ? clip.mark : a.moments.hit * clip.slow;

  useTvShow(a.total === undefined ? undefined : {
    mode: 'finished', title: tech.name, heading: `${a.total}`, text: focus && !strong ? `${c.first}: ${focus.name}. ${worst && words(tech, worst) || focus.about}` : c.allStrong,
    stats: tech.parts.filter((p) => p.id in a.parts).map((p) => ({ label: p.name, value: String(a.parts[p.id]) })),
  });

  const answer = (q: string, v: Answer) => rejudge(tech, clip, { answers: { ...clip.answers, [q]: v } });
  const move = async () => { await rejudge(tech, clip, { fixed: { ...clip.fixed, [picked]: now / clip.slow } }); toast(c.fixed); };
  const see = (id: string) => { setPicked(id); player.current?.go(a.moments[id] * clip.slow); };

  /** Where the hitting hand or foot is, in parts of the picture. */
  const limb = (at: number): Vec => {
    const f = track?.frames.filter((x) => x.p).reduce<Track['frames'][number] | undefined>((x, y) => (!x || Math.abs(y.t - at) < Math.abs(x.t - at) ? y : x), undefined);
    return f?.p && tech.motion ? point(f.p, pointOf(tech.motion.hitJoint, clip.side)) : { x: 0.5, y: 0.5 };
  };
  const total = tech.ball?.lies ? 3 : 2;
  /** Goes to the picture where the ball has to be marked next, and guesses where it is. */
  const look = (step: 'rest' | 'a' | 'b', so: BallMarks) => {
    const from = hit ?? now;
    const next = 2 / (clip.fps ?? 30);
    const at = step === 'rest' ? from - 0.1 * clip.slow : step === 'a' ? from + Math.max(0.02 * clip.slow, next / 2) : so.a!.t + next;
    const hand = limb(from);
    // The ball goes on the way it came from the hand.
    const far = so.a && so.a.t > from ? (at - from) / (so.a.t - from) : 1;
    const guess = step === 'b' ? { x: hand.x + (so.a!.x - hand.x) * far, y: hand.y + (so.a!.y - hand.y) * far } : hand;
    const inside = (v: number) => Math.min(0.97, Math.max(0.03, v));
    setGuess({ x: inside(guess.x), y: inside(guess.y) });
    setMarking(step);
    player.current?.go(at);
  };
  const startBall = () => { setDraft({}); look(tech.ball!.lies ? 'rest' : 'a', {}); replay.current?.scrollIntoView({ block: 'start' }); };
  const place = (p: Vec, at: number) => {
    const next = { ...draft, [marking!]: marking === 'rest' ? p : { ...p, t: at } };
    setDraft(next);
    if (marking === 'b') { setMarking(undefined); void rejudge(tech, clip, { ball: next }); } else look(marking === 'rest' ? 'a' : 'b', next);
  };
  const marks = marking ? draft : clip.ball ?? {};
  const spots: Spot[] = [marks.rest && { ...marks.rest, color: 'notice' }, marks.a, marks.b].filter((x) => !!x);

  return (
    <Page back={tech.name} backTo={pathOf(clip.key, 'film')} title={when(clip.createdAt)}>
      {a.problem ? <Card><p role="alert" className="text-lg font-bold">{c.problem[a.problem][0]}</p><p className="mt-1 text-muted">{c.problem[a.problem][1]} {c.problemSelf}</p>{onRedo && <button type="button" onClick={onRedo} className={`${secondary} mt-3`}>{c.again_}</button>}</Card> : null}
      {a.total !== undefined ? shape ? <Card><ScoreShape parts={tech.parts} scores={a.parts} total={a.total} focus={a.focus} /><p className="mt-1 text-center"><LevelTag score={a.total} /></p></Card> : <BigScore score={a.total} /> : !a.problem && <p className="text-lg font-semibold">{c.noScore}</p>}
      {search.done !== undefined && <div><p role="status" className="text-sm text-muted">{c.ballSearch}</p><div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${search.done * 100}%` }} /></div></div>}
      {search.cut && !clip.ball && blob && <p className="text-sm text-muted">{c.ballCut} <button type="button" className="min-h-11 font-semibold text-accent" onClick={() => void clips.update(clip.id, { step: 'next' })}>{c.ballSearchAgain}</button></p>}
      {a.hint && !(a.hint === 'ball' && clip.step) && <p className="rounded-2xl bg-surface p-3 text-sm"><strong className="text-notice">! </strong>{c.hint[a.hint]}</p>}

      {focus && a.total !== undefined && (
        <Card>
          <p className={label}>{c.first}</p>
          <div className={shape ? 'mt-2 flex gap-4' : 'mt-1'}>
            {shape && <Ring score={a.parts[focus.id]} />}
            <div className="min-w-0 flex-1">
              <h2 className="flex gap-3 text-xl font-bold"><span className="min-w-0 flex-1 break-words">{focus.name}</span>{shape && <span className="tabular-nums">{a.parts[focus.id]}</span>}</h2>
              <p className="mt-1">{strong ? c.allStrong : worst && words(tech, worst) || focus.about}</p>
            </div>
          </div>
          <Link to={pathOf(clip.key, 'train')} className={`${primary} mt-4`}>{c.trainThis}</Link>
        </Card>
      )}

      {(blob || track) && (
        <section ref={replay} className="scroll-mt-4">
          <h2 className={label}>{c.replay}</h2>
          {marking && <div className="mt-2 rounded-2xl bg-surface p-3">
            <p role="status" className="font-bold">{marking === 'rest' ? c.ballRest : marking === 'a' ? c.ballA(total) : c.ballB(total)}</p>
            <p className="text-sm text-muted">{c.ballMove}</p>
            <div className="flex gap-5 font-semibold text-accent">{marking === 'rest' && <button type="button" className="min-h-11" onClick={() => look('a', draft)}>{c.skip}</button>}<button type="button" className="min-h-11" onClick={() => setMarking(undefined)}>{c.cancel}</button></div>
          </div>}
          <div className="mt-2"><Replay blob={blob} track={track} fps={clip.fps} hit={hit} handle={player} onTime={setNow} spots={spots} aim={marking && blob ? { id: marking, start: guess, done: place } : undefined} /></div>
          {moments.length > 0 && !marking && <>
            <div className="mt-3 flex flex-wrap gap-2">{moments.map((m) => <button key={m.id} type="button" aria-pressed={picked === m.id} onClick={() => see(m.id)} className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold ${picked === m.id ? 'border-accent text-accent' : 'border-line'}`}>{m.label}</button>)}</div>
            {Math.abs(now - a.moments[picked] * clip.slow) > 0.004 && <button type="button" onClick={() => void move()} className="mt-1 min-h-11 font-semibold text-accent">{c.fix(moments.find((m) => m.id === picked)?.label ?? '')}</button>}
            {clip.fixed && Object.keys(clip.fixed).length > 0 && <button type="button" onClick={() => void rejudge(tech, clip, { fixed: {} })} className="mt-1 block min-h-11 text-muted underline">{c.reset}</button>}
          </>}
        </section>
      )}

      <section>
        <h2 className={label}>{c.parts}</h2>
        <div className="mt-2 space-y-3">
          {tech.parts.map((p) => {
            const mine = a.checks.filter((x) => x.part === p.id && tech.motion?.measures.some((m) => m.id === x.id));
            const missed = a.missed.flatMap((x) => { const m = tech.motion?.measures.find((q) => q.id === x.id && q.part === p.id); return m && !(m.id === 'beside' && x.why === 'unseen') ? [{ ...x, label: m.label }] : []; });
            const score = a.parts[p.id];
            return (
              <Card key={p.id}>
                <div className="flex items-baseline gap-3"><h3 className="flex-1 text-lg font-bold">{p.name}</h3>{score !== undefined ? <><LevelTag score={score} /><span className="font-display text-2xl font-bold tabular-nums">{score}</span></> : <span className="text-sm text-muted">{c.notJudged}</span>}</div>
                {score !== undefined && !shape && <div className="mt-2"><Meter score={score} /></div>}
                <ul className="mt-3 space-y-3">
                  {mine.map((x) => { const m = tech.motion!.measures.find((q) => q.id === x.id)!; return (
                    <li key={x.id}><p className="flex justify-between gap-3 text-sm text-muted"><span>{m.label}</span><span className="shrink-0 font-semibold text-text tabular-nums">{format(x.value!, m.unit)}</span></p><p>{m[x.side]}</p></li>
                  ); })}
                  {!a.problem && missed.map((x) => <li key={x.id} className="text-sm text-muted">{x.label}: {x.why === 'fps' ? c.needsFps : x.why === 'ball' ? c.needsBall : c.notSeen}</li>)}
                </ul>
                {tech.questions.filter((q) => q.part === p.id).map((q) => (
                  <div key={q.id} role="group" aria-label={q.text} className="mt-3 border-t border-line pt-3">
                    <p className="text-sm text-muted">{tech.motion ? c.yourAnswer : ''}</p><p>{q.text}</p>
                    <div className="mt-2 grid grid-cols-3 gap-2">{ANSWERS.map((v) => <button key={v} type="button" aria-pressed={clip.answers?.[q.id] === v} onClick={() => void answer(q.id, v)} className={`min-h-11 rounded-xl font-semibold ${clip.answers?.[q.id] === v ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{c.answers[v]}</button>)}</div>
                    {clip.answers?.[q.id] && clip.answers[q.id] !== 'yes' && <p className="mt-2">{q.fix}</p>}
                  </div>
                ))}
              </Card>
            );
          })}
        </div>
      </section>

      {tech.ball && track && blob && !a.problem && (
        <Card>
          <h2 className="text-lg font-bold">{c.ball}</h2>
          {a.ball ? <>
            <dl className="mt-2 grid grid-cols-3 gap-2">{[[c.ballSpeed, `${Math.round(a.ball.speed * 3.6)} km/h`], [c.ballAngle, `${Math.round(a.ball.angle)}°`], ...(a.ball.carry !== undefined ? [[c.ballCarry, `${Math.round(a.ball.carry / 5) * 5} m`]] : [])].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-bold tabular-nums">{v}</dd></div>)}</dl>
            {clip.ball?.auto && <p className="mt-2 text-sm">{c.ballFound}</p>}
            <p className="mt-2 text-sm text-muted">{c.ballEstimate}{(clip.fps ?? 30) * clip.slow < 50 && ` ${c.ballNear}`}</p>
          </> : <p className="mt-1 text-muted">{clip.ball?.b ? c.ballBad : c.ballHelp}</p>}
          <button type="button" onClick={startBall} className={`${secondary} mt-3`}>{clip.ball ? c.ballAgain : c.ballStart}</button>
        </Card>
      )}
      <p className="text-sm text-muted">{w.estimate}</p>
      <div className="space-y-2">
        {others.length > 0 && <Link to={`/sports/clips/${clip.id}/compare`} className={secondary}>{c.compare}</Link>}
        {onRedo && !a.problem && <button type="button" onClick={onRedo} className={secondary}>{c.again_}</button>}
        <button type="button" onClick={() => void remove()} className="min-h-12 w-full font-semibold text-danger">{c.delete}</button>
      </div>
    </Page>
  );
}
