import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { sounds } from '../../core/cues/audio';
import { speak } from '../../core/cues/speech';
import { useWakeLock } from '../../core/cues/useWakeLock';
import { vibrate } from '../../core/cues/vibration';
import { settings } from '../../core/data/settings';
import { t } from '../../core/i18n';
import { AirPlayButton } from '../../core/tv/AirPlayButton';
import { useTvShow } from '../../core/tv/show';
import { TvRemote, useRemote } from '../../core/tv/TvRemote';
import { EmptyState } from '../../core/ui/EmptyState';
import { AlertBox } from '../../core/ui/Sheet';
import { pathOf, sessions, type Session } from '../data';
import { stepSeconds, timeline, type Step } from '../plan';
import { w } from '../texts';
import type { Drill } from '../types';
import { useSkill, type SkillData } from '../useSkill';
import { Steps, primary, secondary } from '../ui/bits';
import { Figure } from '../ui/Figure';
import { amount } from './TrainTab';

const r = w.session;

export function SessionPage() {
  const { id = '' } = useParams();
  const s = useLiveQuery(async () => (await sessions.get(id)) ?? null, [id]);
  const data = useSkill(s?.key);
  if (s === null || (s && data === null)) return <div className="pt-safe"><EmptyState page icon="search" title={t.ui.notFound} actions={[{ label: w.tab.sports, to: '/sports' }]} /></div>;
  if (!s || !data) return null;
  const drills = s.drills.flatMap((d) => data.tech.drills.find((x) => x.id === d) ?? []);
  return s.status === 'open' && drills.length ? <Player s={s} data={data} drills={drills} /> : <Finished s={s} data={data} />;
}

const say = (text: string) => { if (settings().voice) speak(text); };
const beep = (name: 'go' | 'pause' | 'countdown' | 'finish') => { if (settings().sound) sounds[name](); };

function Player({ s, data, drills }: { s: Session; data: SkillData; drills: Drill[] }) {
  const go = useNavigate();
  const [steps] = useState(() => timeline(drills));
  const at = Math.min(s.at, steps.length - 1);
  const step = steps[at];
  /** Breaks run by themselves; timed sets start with a tap. */
  const [clock, setClock] = useState<{ step: number; startedAt: number; endsAt: number; stoppedAt?: number }>();
  const [now, setNow] = useState(() => Date.now());
  const [asking, setAsking] = useState(false);
  const remote = useRemote();
  useWakeLock(true);

  const timed = step.kind === 'rest' || step.drill.seconds !== undefined;
  const mine = clock?.step === at ? clock : undefined;
  const drill = step.kind === 'rest' ? step.next : step.drill;

  const move = useCallback(async (to: number, done: boolean) => {
    const finished = to >= steps.length;
    setClock(undefined);
    await sessions.update(s.id, { at: Math.max(0, Math.min(to, steps.length)), setsDone: s.setsDone + (done ? 1 : 0), ...(finished && { status: 'done', finishedAt: Date.now() }) });
    if (finished) { beep('finish'); say(r.finished); }
  }, [s.id, s.setsDone, steps.length]);

  const begin = useCallback((x: Step, index: number) => { const start = Date.now(); setNow(start); setClock({ step: index, startedAt: start, endsAt: start + stepSeconds(x) * 1000 }); }, []);

  // Announces each step once.
  const told = useRef(-1);
  useEffect(() => {
    if (told.current === at) return;
    const first = told.current === -1;
    told.current = at;
    if (step.kind === 'rest') { begin(step, at); beep('pause'); say(r.sayRest(step.seconds, step.next.name)); }
    else if (step.set === 1 || first) say(r.say(step.drill.name, amount(step.drill)));
  }, [at, step, begin]);

  const lastBeep = useRef(0);
  const over = useRef(false);
  useEffect(() => { over.current = false; }, [at]);
  useEffect(() => {
    if (!mine || mine.stoppedAt) return;
    const id = setInterval(() => {
      const time = Date.now();
      setNow(time);
      const left = Math.ceil((mine.endsAt - time) / 1000);
      if (left > 0 && left <= settings().countdownBeeps && lastBeep.current !== left) beep('countdown');
      lastBeep.current = left;
      if (left > 0 || over.current) return;
      over.current = true;
      if (step.kind === 'rest') beep('go');
      if (settings().vibration) vibrate(200);
      void move(at + 1, step.kind === 'work');
    }, 100);
    return () => clearInterval(id);
  }, [mine, at, step, move]);

  const toggle = () => {
    if (!mine) { beep('go'); return begin(step, at); }
    const time = Date.now();
    setNow(time);
    setClock(mine.stoppedAt ? { ...mine, startedAt: mine.startedAt + time - mine.stoppedAt, endsAt: mine.endsAt + time - mine.stoppedAt, stoppedAt: undefined } : { ...mine, stoppedAt: time });
  };
  const main = !timed ? { label: r.done, run: () => void move(at + 1, true) } : { label: !mine ? r.begin : mine.stoppedAt ? r.goOn : r.pause, run: toggle };
  const skip = () => void move(at + 1, false);
  const back = () => { let i = at - 1; while (i > 0 && steps[i].kind === 'rest') i--; void move(Math.max(0, i), false); };
  const left = mine ? Math.max(0, Math.ceil((mine.endsAt - (mine.stoppedAt ?? now)) / 1000)) : stepSeconds(step);

  const part = r.part(step.block + 1, drills.length);
  const set = step.kind === 'work' ? r.set(step.set, step.drill.sets) : undefined;
  const following = steps.slice(at + 1).find((x) => x.kind === 'work');
  const next = step.kind === 'work' && following?.kind === 'work' ? (following.drill === step.drill ? r.set(following.set, following.drill.sets) : following.drill.name) : undefined;
  const sum = (list: Step[]) => list.reduce((x, y) => x + stepSeconds(y), 0) * 1000;
  useTvShow({
    mode: 'run', title: data.tech.name, label: step.kind === 'rest' ? r.rest : set, tone: step.kind === 'rest' ? 'info' : 'accent', layout: step.kind === 'rest' ? 'number' : 'picture',
    heading: drill.name, steps: drill.steps, timer: mine, paused: !!mine?.stoppedAt, value: timed ? undefined : { text: String(drill.reps), unit: '×' },
    next: next, progress: part, plan: { before: sum(steps.slice(0, at)), now: stepSeconds(step) * 1000, after: sum(steps.slice(at + 1)) }, cue: { id: `${at}`, sound: step.kind === 'rest' ? 'pause' : 'go' },
  }, [{ id: 'main', ...main }, { id: 'back', label: r.back, run: back }, { id: 'skip', label: r.skip, run: skip }]);

  const stop = async (end: boolean) => {
    if (end) await sessions.update(s.id, s.setsDone ? { status: 'done', finishedAt: Date.now() } : { status: 'stopped' });
    if (!end || !s.setsDone) go(pathOf(s.key, 'train'), { replace: true });
  };
  const ask = asking && (
    <AlertBox title={r.stopTitle} body={r.stopText} onCancel={() => setAsking(false)}>
      <div className="mt-5 space-y-2"><button type="button" data-autofocus className={secondary} onClick={() => setAsking(false)}>{r.goOn}</button><button type="button" className={secondary} onClick={() => void stop(false)}>{r.later}</button><button type="button" className="min-h-12 w-full font-semibold text-danger" onClick={() => void stop(true)}>{r.end}</button></div>
    </AlertBox>
  );
  if (remote) return <TvRemote />;
  return (
    <div className="flex h-full flex-col">
      <div className="pt-safe flex items-center gap-2 px-4"><button type="button" onClick={() => setAsking(true)} className="min-h-12 pr-3 font-semibold text-accent">{r.stop}</button><span className="flex-1 text-center text-sm text-muted">{part}</span><AirPlayButton /></div>
      <div aria-hidden className="mx-4 mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-accent" style={{ width: `${(at / steps.length) * 100}%` }} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4"><div className="mx-auto max-w-2xl">
        <p className={`text-center font-bold ${step.kind === 'rest' ? 'text-info' : 'text-accent'}`}>{step.kind === 'rest' ? r.rest : set}</p>
        <h1 className="text-center text-2xl font-bold break-words">{step.kind === 'rest' ? r.next(drill.name) : drill.name}</h1>
        <p className="my-3 text-center font-display text-7xl font-bold tabular-nums" role={timed ? 'timer' : undefined}>{timed ? left : `${drill.reps}×`}</p>
        {drill.demo && data.tech.demo && <Figure key={drill.id} poses={data.tech.demo} range={drill.demo} className="mb-4 max-h-52" />}
        <Steps list={drill.steps} />
        {next && <p className="mt-4 text-center text-muted">{r.next(next)}</p>}
      </div></div>
      <div className="pb-safe border-t border-line px-4 pt-3"><div className="mx-auto max-w-2xl">
        <button type="button" onClick={main.run} className={primary}>{main.label}</button>
        <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={back} disabled={at === 0} className={secondary}>{r.back}</button><button type="button" onClick={skip} className={secondary}>{r.skip}</button></div>
      </div></div>
      {ask}
    </div>
  );
}

function Finished({ s, data }: { s: Session; data: SkillData }) {
  const go = useNavigate();
  const min = Math.max(1, Math.round(((s.finishedAt ?? s.updatedAt) - s.createdAt) / 60_000));
  const focus = data.tech.parts.find((p) => p.id === s.focus)?.name;
  useTvShow({ mode: 'finished', title: data.tech.name, heading: r.finished, stats: [{ label: r.sets, value: String(s.setsDone) }, { label: r.time, value: r.minutes(min) }] });
  return (
    <div className="pt-safe pb-safe flex h-full flex-col overflow-y-auto px-4">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-6 text-center">
        <div><h1 className="text-3xl font-bold">{r.finished}</h1><p className="mt-1 text-muted">{data.tech.name}{focus && ` · ${focus}`}</p></div>
        <dl className="grid grid-cols-2 gap-3">{[[r.sets, s.setsDone], [r.time, r.minutes(min)]].map(([k, v]) => <div key={k} className="rounded-2xl bg-surface p-4"><dt className="text-sm text-muted">{k}</dt><dd className="text-2xl font-bold tabular-nums">{v}</dd></div>)}</dl>
        <div role="group" aria-label={r.feelTitle}><p className="mb-2 font-semibold">{r.feelTitle}</p><div className="grid grid-cols-3 gap-2">{(['easy', 'right', 'hard'] as const).map((f) => <button key={f} type="button" aria-pressed={s.feel === f} onClick={() => void sessions.update(s.id, { feel: f })} className={`min-h-12 rounded-xl font-semibold ${s.feel === f ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{r.feel[f]}</button>)}</div></div>
        <p className="text-muted">{r.after}</p>
      </div>
      <button type="button" className={`${primary} mx-auto mb-3 max-w-md`} onClick={() => go(pathOf(s.key, 'progress'), { replace: true })}>{r.close}</button>
    </div>
  );
}
