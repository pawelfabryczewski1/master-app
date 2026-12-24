import type { Part } from '../types';
import { w } from '../texts';
import { corner, lines, SHAPE } from './shape';

type Scores = Record<string, number>;
const LINE = 15;

/** All parts at once: the further out a corner, the better the part. Parts without a score are left out of the shape. */
export function ScoreShape({ parts, scores, total, before, focus }: { parts: Part[]; scores: Scores; total?: number; before?: Scores; focus?: string }) {
  const n = parts.length;
  const outline = (s: Scores) => parts.flatMap((p, i) => (p.id in s ? [corner(i, n, s[p.id] / 100)] : [])).map((q) => `${q.x},${q.y}`).join(' ');
  const ring = (share: number) => parts.map((_, i) => corner(i, n, share)).map((q) => `${q.x},${q.y}`).join(' ');
  const names = parts.map((p, i) => {
    const at = corner(i, n);
    const text = lines(p.name);
    const [side, high] = [Math.abs(at.x) < 1 ? 0 : Math.sign(at.x), (text.length + 1) * LINE];
    // Above the top corner, below the lower ones, and centred on the height of those at the side.
    const top = at.y < -SHAPE.radius * 0.7 ? at.y - high - 8 : at.y > SHAPE.radius * 0.7 ? at.y + 8 : at.y - high / 2;
    return { p, text, x: at.x + side * 10, top, high, anchor: side === 0 ? 'middle' as const : side > 0 ? 'start' as const : 'end' as const };
  });
  const from = Math.min(-SHAPE.radius, ...names.map((x) => x.top)) - 6;
  const to = Math.max(SHAPE.radius, ...names.map((x) => x.top + x.high)) + 6;
  const said = [total === undefined ? '' : w.points(total), ...parts.map((p) => `${p.name}: ${scores[p.id] ?? w.clip.notJudged}`)].filter(Boolean).join(', ');
  return (
    <svg role="img" aria-label={said} viewBox={`${-SHAPE.width / 2} ${from} ${SHAPE.width} ${to - from}`} className="mx-auto block w-full max-w-md">
      <g fill="none" stroke="var(--color-line)">
        {[0.25, 0.5, 0.75, 1].map((s) => <polygon key={s} points={ring(s)} />)}
        {parts.map((p, i) => { const q = corner(i, n); return <line key={p.id} x2={q.x} y2={q.y} />; })}
      </g>
      {before && <polygon points={outline(before)} fill="none" stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="4 4" strokeLinejoin="round" />}
      <polygon points={outline(scores)} fill="var(--color-accent)" fillOpacity={0.18} stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" />
      {parts.map((p, i) => { if (!(p.id in scores)) return null; const q = corner(i, n, scores[p.id] / 100); return <circle key={p.id} cx={q.x} cy={q.y} r={p.id === focus ? 5.5 : 4} fill={p.id === focus ? 'var(--color-accent)' : 'var(--color-surface)'} stroke="var(--color-accent)" strokeWidth={2.5} />; })}
      {total !== undefined && <text y={13} textAnchor="middle" className="font-display font-bold" fontSize={40} fill="var(--color-text)" stroke="var(--color-surface)" strokeWidth={5} paintOrder="stroke" strokeLinejoin="round">{total}</text>}
      {names.map(({ p, text, x, top, anchor }) => (
        <text key={p.id} x={x} y={top + 12} textAnchor={anchor} fontSize={13} fill="var(--color-muted)" className="font-semibold">
          {text.map((l, i) => <tspan key={i} x={x} dy={i ? LINE : 0}>{l}</tspan>)}
          <tspan x={x} dy={LINE} fill="var(--color-text)" className="font-bold">{scores[p.id] ?? '–'}</tspan>
        </text>
      ))}
    </svg>
  );
}
