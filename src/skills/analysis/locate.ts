// Finds the hit anywhere in a clip, so that the person only has to point roughly at it, or not at all.
import type { Technique } from '../types';
import { Motion, Unseen, type MotionOptions } from './motion';
import type { Track } from './track';

/** The first moments of a clip: the body tracking still settles, and a hit there has no run-up to judge. */
const SETTLE = 0.4;

/** Real pictures per second that are enough to find the hit. With more, one wrongly placed foot looks like the fastest moment. */
export const LOOK = 20;
/** The same track with about that many pictures. */
export function thinned(track: Track, slow: number): Track {
  const every = Math.max(1, Math.round((track.fps * slow) / LOOK));
  return every === 1 ? track : { ...track, fps: track.fps / every, frames: track.frames.filter((_, i) => i % every === 0) };
}

/** Seconds of the video. Undefined when nothing looks like the technique, or when it has no fast moment to look for. */
export function locateHit(tech: Technique, track: Track, o: Omit<MotionOptions, 'forward'> & { mark: number }): number | undefined {
  const rules = tech.motion;
  if (!rules || rules.hitBy === 'mark') return undefined;
  const slow = o.slow ?? 1;
  try {
    const m = new Motion(track, { ...o, forward: rules.forward });
    // Few pictures per second blur the fastest moment, so less speed is enough.
    const least = rules.minSpeed * (m.fps < 24 ? 0.6 : 1);
    const speed = (t: number) => {
      if (!rules.looksRight(m, t)) return 0;
      const v = m.speed(`main.${rules.hitJoint}`, t);
      // With several hits in one clip, the one near the mark is meant.
      return v < least ? 0 : v / (1 + Math.abs(t - o.mark / slow) / 8);
    };
    const best = m.most(speed, m.start + SETTLE, m.end);
    return best && best.value > 0 ? best.t * slow : undefined;
  } catch (e) { if (e instanceof Unseen) return undefined; throw e; }
}
