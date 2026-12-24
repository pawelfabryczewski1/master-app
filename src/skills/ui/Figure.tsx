import { useEffect, useRef, useState } from 'react';
import { w } from '../texts';
import type { Range } from '../types';
import { bodyAt, type Pose, type Pt } from './figure';

const SCALE = 100;
const LINES: [string, 'other' | 'main'][] = [['other', 'other'], ['main', 'main']];

/** The drawn demo, playing slowly in a loop. With reduced motion it stands at the most telling picture. */
export function Figure({ poses, range, className = '' }: { poses: Pose[]; range?: Range; className?: string }) {
  const [from, to] = range ?? [poses[0].t, poses.at(-1)!.t];
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [t, setT] = useState(calm ? Math.min(to, Math.max(from, 0)) : from);
  const box = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (calm) return;
    let id = 0; let begin = 0;
    const HOLD = 0.7;
    const tick = (now: number) => {
      begin ||= now;
      // A quarter of the real speed, with a short stop at the end.
      const s = (((now - begin) / 1000) * 0.3) % (to - from + HOLD * 0.3);
      setT(Math.min(to, from + s));
      id = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver(([e]) => { cancelAnimationFrame(id); if (e.isIntersecting) id = requestAnimationFrame(tick); });
    seen.observe(box.current!);
    return () => { seen.disconnect(); cancelAnimationFrame(id); };
  }, [from, to, calm]);

  // The frame holds everything the body does; the ball may fly out of it.
  const points = Array.from({ length: 9 }, (_, i) => bodyAt(poses, from + ((to - from) * i) / 8)).flatMap((b) => Object.entries(b).filter(([k]) => k !== 'ball').map(([, p]) => p));
  const xs = points.map((p) => p.x);
  // Taller only for jumps, so all other figures keep their size.
  const top = Math.max(1.45, ...points.map((p) => p.y + 0.12)) * SCALE;
  const [x0, x1] = [Math.min(...xs) - 0.25, Math.max(...xs) + 0.35];
  const b = bodyAt(poses, t);
  const P = (p: Pt) => `${(p.x * SCALE).toFixed(1)},${(-p.y * SCALE).toFixed(1)}`;
  const line = (who: 'main' | 'other', list: string[]) => list.map((k) => P(b[`${who}.${k}` as 'main.hip'])).join(' ');
  return (
    <svg ref={box} viewBox={`${x0 * SCALE} ${-top} ${(x1 - x0) * SCALE} ${top + 7}`} role="img" aria-label={w.train.demo} className={`w-full rounded-2xl bg-surface-2 ${className}`}>
      <line x1={x0 * SCALE} x2={x1 * SCALE} y1="1" y2="1" stroke="var(--color-floor)" strokeWidth="2" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {LINES.map(([who]) => (
          <g key={who} stroke={who === 'main' ? 'var(--color-accent)' : 'var(--color-figure)'} strokeWidth="5" opacity={who === 'main' ? 1 : 0.55}>
            <polyline points={line(who as 'main', ['shoulder', 'elbow', 'wrist'])} />
            <polyline points={line(who as 'main', ['hip', 'knee', 'ankle'])} />
            <polyline points={line(who as 'main', ['ankle', 'heel', 'toe', 'ankle'])} strokeWidth="3" />
          </g>
        ))}
        <line x1={b['main.shoulder'].x * SCALE} y1={-b['main.shoulder'].y * SCALE} x2={b['main.hip'].x * SCALE} y2={-b['main.hip'].y * SCALE} stroke="var(--color-figure)" strokeWidth="7" />
      </g>
      <circle cx={(b.nose.x - 0.02) * SCALE} cy={-b.nose.y * SCALE} r="7.5" fill="var(--color-figure)" />
      <circle cx={b.ball.x * SCALE} cy={-b.ball.y * SCALE} r="6" fill="var(--color-info)" />
    </svg>
  );
}
