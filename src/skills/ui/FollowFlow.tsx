import { useCallback, useEffect, useRef, useState } from 'react';
import { locateHit, thinned } from '../analysis/locate';
import { boxOf, type Box } from '../analysis/person';
import type { Track } from '../analysis/track';
import { w } from '../texts';
import type { Technique } from '../types';
import { Card, Page, secondary, useBlobUrl } from './bits';
import { drawBody } from './Replay';

const m = w.model;
const c = w.clip;
/** Real seconds from which on the video is followed again around the hit, so that nothing before or after it is missing. */
const OFF = 0.15;
/** `mark`: the hit, when it was found, otherwise the marked moment. */
export interface Followed { mark: number; track: Track; poster?: Blob; moving: boolean; cut: boolean }

/** Finds the people at the marked moment, asks who is meant when that isn't clear, and follows that person. */
export function FollowFlow({ blob, tech, side, heightCm, mark, slow, onStep, onDone, back }: { blob: Blob; tech: Technique; side: 'left' | 'right'; heightCm: number; mark: number; slow?: number; /** Where the work is, so that a cut-off is noticed. */ onStep: (step?: 'body') => Promise<void>; onDone: (r: Followed) => Promise<void>; back: () => void }) {
  const [state, setState] = useState<'looking' | 'choose' | 'loading' | 'working' | 'failed'>('looking');
  const [seen, setSeen] = useState<{ picture: Blob; people: Box[] }>();
  const [error, setError] = useState<{ load: boolean; text: string }>();
  const [missed, setMissed] = useState(false);
  const [done, setDone] = useState(0);
  const picture = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController>(undefined);
  const url = useBlobUrl(seen?.picture);

  const step = useRef(onStep);
  useEffect(() => { step.current = onStep; });
  const attempt = useCallback(async (run: (signal: AbortSignal, engine: typeof import('../analysis/track.browser')) => Promise<void>) => {
    stop.current?.abort();
    const control = stop.current = new AbortController();
    try { await run(control.signal, await import('../analysis/track.browser')); } catch (e) {
      void step.current();
      if (control.signal.aborted) return;
      console.error(e);
      setError({ load: e instanceof Error && e.name === 'LoadError', text: String(e).slice(0, 200) });
      setState('failed');
    }
  }, []);

  const follow = (person: Box) => attempt(async (signal, { followPerson }) => {
    setState('loading'); setDone(0);
    await onStep('body');
    const track = (at: number, box: Box) => followPerson(blob, {
      mark: at, ...tech.film, slow, person: box, signal,
      onStart: () => setState('working'),
      onFrame: (from, points, share) => {
        setDone(share);
        const to = picture.current;
        if (!to) return;
        if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
        const g = to.getContext('2d')!;
        g.drawImage(from, 0, 0);
        if (points) drawBody(g, points, to.width, to.height);
      },
    });
    let r = await track(mark, person);
    signal.throwIfAborted();
    // Like in one's own clips, the mark may be a little off. With a moving camera or an unknown speed nothing can be found.
    const hit = !r.moving && slow !== undefined ? locateHit(tech, thinned(r.track, slow), { mark, slow, side, heightCm }) : undefined;
    const near = hit === undefined ? undefined : r.track.frames.reduce((a, b) => (Math.abs(b.t - hit) < Math.abs(a.t - hit) ? b : a)).p;
    const there = near && boxOf(near);
    if (hit !== undefined && there && Math.abs(hit - mark) > OFF * slow!) r = await track(hit, there);
    await onDone({ ...r, mark: hit ?? mark });
  });
  const look = () => attempt(async (signal, { findPeople }) => {
    setState('looking');
    const r = await findPeople(blob, mark, signal);
    signal.throwIfAborted();
    setSeen(r);
    if (r.people.length === 1) void follow(r.people[0]); else setState('choose');
  });
  const tap = (x: number, y: number) => attempt(async (signal, { findPeople }) => {
    setState('looking'); setMissed(false);
    const r = await findPeople(blob, mark, signal, { x, y });
    signal.throwIfAborted();
    if (r.people.length) void follow(r.people[0]); else { setMissed(true); setState('choose'); }
  });
  const first = useRef(look);
  useEffect(() => { void first.current(); return () => stop.current?.abort(); }, []);

  const none = !seen?.people.length;
  const title = { looking: m.looking, choose: m.who, loading: c.loading, working: m.working, failed: error?.load ? c.failed : c.broken }[state];
  return (
    <Page back={m.other} onBack={back} title={title} sub={state === 'choose' ? (none ? m.nobody : m.whoHelp) : undefined}>
      {state === 'failed' && <Card><p role="alert" className="text-muted">{error?.load ? c.failedText : c.brokenText}</p>{error && <p className="mt-2 break-words text-sm text-muted">{c.detail(error.text)}</p>}<button type="button" className={`${secondary} mt-3`} onClick={() => void look()}>{c.again}</button></Card>}
      {missed && state === 'choose' && <p role="alert" className="text-danger">{m.notThere}</p>}
      {(state === 'choose' || state === 'looking') && url && (
        <div className={`relative mx-auto w-fit ${state === 'looking' ? 'opacity-50' : ''}`}>
          <img src={url} alt="" className="max-h-[60dvh] max-w-full cursor-crosshair rounded-2xl" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); void tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }} />
          {/* The larger ones first, so a small person in front of a large one can still be tapped. */}
          {seen?.people.map((b, i) => (
            <button key={i} type="button" aria-label={m.person(i + 1)} onClick={() => void follow(b)} className="absolute min-h-11 min-w-11 -translate-1/2 rounded-xl border-3 border-accent bg-black/10" style={{ left: `${(b.x + b.w / 2) * 100}%`, top: `${(b.y + b.h / 2) * 100}%`, width: `${b.w * 100 + 2}%`, height: `${b.h * 100 + 4}%` }}>
              <span aria-hidden className="absolute top-0 left-0 rounded-br-lg bg-accent px-2 font-bold text-on-accent">{i + 1}</span>
            </button>
          ))}
        </div>
      )}
      {state === 'looking' && <p role="status" className="text-muted">{c.loading}</p>}
      {(state === 'loading' || state === 'working') && <>
        <canvas ref={picture} className={`mx-auto max-h-[55dvh] max-w-full rounded-2xl bg-surface-2 ${state === 'loading' ? 'hidden' : ''}`} />
        <div role="progressbar" aria-label={m.working} aria-valuenow={Math.round(done * 100)} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${done * 100}%` }} /></div>
      </>}
      <button type="button" className={secondary} onClick={back}>{c.cancel}</button>
    </Page>
  );
}
