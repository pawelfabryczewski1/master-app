import { useState } from 'react';
import { locale } from '../../core/i18n';
import { w } from '../texts';

export interface TrendPoint { at: number; value: number }
const day = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

/** One value over time: a line, the last value in words, a crosshair to read the others, and a table. */
export function Trend({ points, max, unit = '', name }: { points: TrendPoint[]; max?: number; unit?: string; name: string }) {
  const [at, setAt] = useState<number>();
  const list = [...points].sort((a, b) => a.at - b.at);
  if (!list.length) return null;
  const [W, H, L, R, T, B] = [340, 150, 30, 44, 12, 22];
  const top = max ?? niceTop(Math.max(...list.map((p) => p.value)));
  const span = list.at(-1)!.at - list[0].at || 1;
  const x = (p: TrendPoint) => (list.length === 1 ? (L + W - R) / 2 : L + ((p.at - list[0].at) / span) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const last = list.at(-1)!;
  const shown = at === undefined ? undefined : list[at];
  const near = (clientX: number, box: DOMRect) => {
    const px = ((clientX - box.left) / box.width) * W;
    setAt(list.reduce((best, p, i) => (Math.abs(x(p) - px) < Math.abs(x(list[best]) - px) ? i : best), 0));
  };
  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" tabIndex={0} aria-label={`${name}: ${list.map((p) => `${day(p.at)} ${p.value}${unit}`).join(', ')}`}
          onPointerMove={(e) => near(e.clientX, e.currentTarget.getBoundingClientRect())} onPointerDown={(e) => near(e.clientX, e.currentTarget.getBoundingClientRect())} onPointerLeave={() => setAt(undefined)} onBlur={() => setAt(undefined)}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') setAt(Math.max(0, (at ?? list.length) - 1)); if (e.key === 'ArrowRight') setAt(Math.min(list.length - 1, (at ?? -1) + 1)); }}>
          {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">{v}</text></g>)}
          {shown && <line x1={x(shown)} x2={x(shown)} y1={T} y2={H - B} stroke="var(--color-muted)" />}
          <polyline points={list.map((p) => `${x(p)},${y(p.value)}`).join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {list.map((p) => <circle key={p.at} cx={x(p)} cy={y(p.value)} r={p === shown ? 6 : 4} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth="2" />)}
          <text x={x(last) + 10} y={y(last.value) + 5} fontSize="15" fontWeight="700" fill="var(--color-text)">{last.value}{unit}</text>
          <text x={x(list[0])} y={H - 6} fontSize="11" textAnchor={list.length === 1 ? 'middle' : 'start'} fill="var(--color-muted)">{day(list[0].at)}</text>
          {list.length > 1 && <text x={x(last)} y={H - 6} fontSize="11" textAnchor="end" fill="var(--color-muted)">{day(last.at)}</text>}
        </svg>
        {shown && <p className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-surface-2 px-2 py-1 text-sm whitespace-nowrap" style={{ left: `${Math.min(85, Math.max(15, (x(shown) / W) * 100))}%` }}><strong>{shown.value}{unit}</strong> <span className="text-muted">{day(shown.at)}</span></p>}
      </div>
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center text-muted">{w.progress.table}</summary>
        <table className="w-full"><thead><tr className="text-left text-muted"><th className="py-1 font-semibold">{w.progress.date}</th><th className="font-semibold">{w.progress.value}</th></tr></thead>
          <tbody>{[...list].reverse().map((p) => <tr key={p.at} className="border-t border-line"><td className="py-1.5">{day(p.at)}</td><td className="tabular-nums">{p.value}{unit}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
/** A round number with an easy half. */
function niceTop(v: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  return [2, 4, 6, 8, 10].map((m) => m * p).find((x) => x >= v) ?? 10 * p;
}
