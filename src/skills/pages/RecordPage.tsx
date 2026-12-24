import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { sounds } from '../../core/cues/audio';
import { speak } from '../../core/cues/speech';
import { useWakeLock } from '../../core/cues/useWakeLock';
import { settings } from '../../core/data/settings';
import { Icon } from '../../core/ui/Icon';
import { keyOf, pathOf } from '../data';
import { w } from '../texts';
import { useSkill } from '../useSkill';
import { ImportButton, takeClip } from './FilmTab';

const TYPES = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const r = w.record;

/** Films with a countdown, so one person can do it alone, and stops by itself. */
export function RecordPage() {
  const { sport = '', tech = '' } = useParams();
  const key = keyOf(sport, tech);
  const data = useSkill(key);
  const go = useNavigate();
  const view = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream>(undefined);
  const recorder = useRef<MediaRecorder>(undefined);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [state, setState] = useState<'starting' | 'ready' | 'countdown' | 'recording' | 'saving' | 'denied'>('starting');
  const [fps, setFps] = useState<number>();
  const [delay, setDelay] = useState(10);
  const [length, setLength] = useState(8);
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState('');
  useWakeLock(true);

  useEffect(() => {
    let gone = false;
    setState('starting');
    const open = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        setFps(Math.round(s.getVideoTracks()[0].getSettings().frameRate ?? 0) || undefined);
        if (view.current) { view.current.srcObject = s; await view.current.play().catch(() => undefined); }
        setState('ready');
      } catch (e) { console.error(e); if (!gone) setState('denied'); }
    };
    void open();
    return () => {
      gone = true;
      if (recorder.current?.state === 'recording') { recorder.current.onstop = null; recorder.current.stop(); }
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const record = useCallback(() => {
    const s = stream.current;
    if (!s || !data?.skill) return;
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(s, { ...(type && { mimeType: type }), videoBitsPerSecond: 10_000_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = async () => {
      setState('saving');
      const got = await takeClip(data, new Blob(parts, { type: (rec.mimeType || 'video/mp4').split(';')[0] }));
      if ('id' in got) go(`/sports/clips/${got.id}`, { replace: true }); else { setProblem(got.problem); setState('ready'); }
    };
    recorder.current = rec;
    rec.start(1000);
    setLeft(length);
    setState('recording');
  }, [data, go, length]);

  // One clock for the countdown and for the recording, from points in time.
  useEffect(() => {
    if (state !== 'countdown' && state !== 'recording') return;
    const total = state === 'countdown' ? delay : length;
    const end = performance.now() + total * 1000;
    let last = total;
    const { sound, voice } = settings();
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      if (s === last) return;
      last = s; setLeft(s);
      if (state === 'countdown' && sound && s > 0 && s <= 3) sounds.countdown();
      if (s > 0) return;
      clearInterval(id);
      if (sound) (state === 'countdown' ? sounds.go : sounds.finish)();
      if (state === 'countdown') { if (voice) speak(r.go); record(); } else recorder.current?.stop();
    }, 100);
    return () => clearInterval(id);
  }, [state, delay, length, record]);

  const start = () => {
    setProblem('');
    if (!delay) return record();
    setLeft(delay); setState('countdown');
    if (settings().voice) speak(r.soon);
  };
  const stop = () => { if (state === 'recording') recorder.current?.stop(); else setState('ready'); };
  const close = () => go(pathOf(key, 'film'), { replace: true });
  const live = state === 'countdown' || state === 'recording';
  const chip = (on: boolean) => `min-h-11 rounded-full px-3 font-semibold ${on ? 'bg-accent text-on-accent' : 'bg-surface-2'}`;

  if (state === 'denied') {
    return (
      <div className="pt-safe pb-safe flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">{r.denied}</h1><p className="max-w-md text-muted">{r.deniedText}</p>
        {data?.skill && <div className="w-full max-w-sm"><ImportButton data={data} /></div>}
        <button type="button" onClick={close} className="min-h-12 px-6 font-semibold text-accent">{r.close}</button>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-bg sideways:flex-row">
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
        <video ref={view} muted playsInline aria-label={r.title} className={`size-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`} />
        {!live && <div aria-hidden className="pointer-events-none absolute inset-[8%] rounded-3xl border-2 border-dashed border-white/50" />}
        {state === 'ready' && <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/60 px-4 py-1.5 text-center text-sm text-white">{r.frame}{fps ? ` · ${r.fps(fps)}` : ''}</p>}
        {state === 'countdown' && <p role="timer" className="absolute inset-0 flex items-center justify-center text-[40vmin] font-black text-white tabular-nums [text-shadow:0_0_24px_#000]">{left}</p>}
        {state === 'recording' && <p role="status" className="absolute inset-x-0 top-[max(var(--safe-t),16px)] mx-auto flex w-fit items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-lg font-bold text-white"><span aria-hidden className="size-3 animate-pulse rounded-full bg-red-500" />{r.recording(left)}</p>}
        <button type="button" onClick={close} aria-label={r.close} className="absolute top-[max(var(--safe-t),12px)] left-[max(var(--safe-l),12px)] flex size-12 items-center justify-center rounded-full bg-black/60 text-xl text-white">✕</button>
        {!live && <button type="button" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')} aria-label={r.turn} className="absolute top-[max(var(--safe-t),12px)] right-3 flex size-12 items-center justify-center rounded-full bg-black/60 text-white"><Icon name="repeat" /></button>}
      </div>
      <div className="pb-safe flex shrink-0 flex-col justify-center gap-3 p-4 sideways:w-72 sideways:overflow-y-auto">
        {!live && <>
          <div role="group" aria-label={r.delay} className="flex items-center gap-2"><span className="flex-1 text-muted">{r.delay}</span>{[0, 5, 10].map((s, i) => <button key={s} type="button" aria-pressed={delay === s} onClick={() => setDelay(s)} className={chip(delay === s)}>{r.delays[i]}</button>)}</div>
          <div role="group" aria-label={r.length} className="flex items-center gap-2"><span className="flex-1 text-muted">{r.length}</span>{[5, 8, 15].map((s) => <button key={s} type="button" aria-pressed={length === s} onClick={() => setLength(s)} className={chip(length === s)}>{w.train.seconds(s)}</button>)}</div>
        </>}
        {problem && <p role="alert" className="text-danger">{problem}</p>}
        {live ? <button type="button" onClick={stop} className="min-h-16 w-full rounded-2xl bg-danger text-xl font-bold text-on-danger">{r.stop}</button>
          : <button type="button" onClick={start} disabled={state !== 'ready' || !data?.skill} className="min-h-16 w-full rounded-2xl bg-accent text-xl font-bold text-on-accent disabled:opacity-40">{state === 'starting' ? r.starting : r.start}</button>}
      </div>
    </div>
  );
}
