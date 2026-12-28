import { useEffect, useRef, useState } from 'react';
import type { Repo } from '../../core/data/repo';
import { SOME_HEIGHT } from '../analysis/compare';
import type { BallMarks } from '../analysis/score';
import { trackOf, type Benchmark, type Clip } from '../data';
import type { Technique } from '../types';

/** Looks for the ball after the body has been judged; `judge` then judges again. */
export function useBallSearch<T extends Clip | Benchmark>(tech: Technique, clip: T, blob: Blob | undefined, table: Pick<Repo<T>, 'get' | 'update'>, judge: (now: T, ball?: BallMarks) => Promise<unknown>) {
  const waiting = clip.step === 'next' && !!blob;
  const running = useRef(false);
  const stop = useRef<AbortController>(undefined);
  const [done, setDone] = useState<number>();
  const finish = useRef(judge);
  useEffect(() => { finish.current = judge; });
  useEffect(() => {
    if (!waiting || running.current) return;
    const control = new AbortController();
    running.current = true;
    const at = (step: 'next' | 'ball') => table.update(clip.id, { step } as Parameters<typeof table.update>[1]);
    void (async () => {
      let ball: BallMarks | undefined;
      try {
        // Lets the score appear first.
        await new Promise((r) => { setTimeout(r, 400); });
        control.signal.throwIfAborted();
        const track = await trackOf(clip.id);
        setDone(0);
        await at('ball');
        const { findBall } = await import('../analysis/ball.browser');
        if (track) ball = await findBall(blob, tech, track, { mark: clip.mark ?? 0, slow: clip.slow ?? 1, side: clip.side, heightCm: clip.heightCm ?? SOME_HEIGHT, signal: control.signal, onStep: setDone });
      } catch (e) { if (!control.signal.aborted) console.error(e); }
      running.current = false;
      // Left the page: go on next time.
      if (control.signal.aborted) return at('next');
      // The person may have answered or marked something in the meantime.
      const now = await table.get(clip.id);
      if (now) await finish.current(now, now.ball ?? ball);
      setDone(undefined);
    })();
    stop.current = control;
  }, [waiting, blob, clip, tech, table]);
  useEffect(() => () => stop.current?.abort(), []);
  return { done, cut: clip.step === 'ball' && done === undefined };
}
