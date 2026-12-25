import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../core/ui/Icon';
import { levelOf, type Level } from '../analysis/score';
import { w } from '../texts';

export const primary = 'flex min-h-14 w-full items-center justify-center rounded-2xl bg-accent px-4 text-lg font-bold text-on-accent disabled:opacity-40';
export const secondary = 'flex min-h-12 w-full items-center justify-center rounded-xl bg-surface-2 px-4 font-semibold disabled:opacity-40';
export const field = 'min-h-12 w-full rounded-xl border border-line bg-bg px-3 text-[17px]';
export const label = 'text-sm font-bold tracking-wide text-muted uppercase';

/** A detail screen: the way back, a title, then the content. */
export function Page({ back, backTo, onBack, title, sub, right, children, footer }: { back: string; backTo?: string; /** Instead of an address. */ onBack?: () => void; title: string; sub?: string; right?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const go = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10">
        <div className="mx-auto max-w-2xl">
          <div className="pt-safe flex items-center justify-between"><button type="button" onClick={() => (onBack ? onBack() : go(backTo!))} className="flex min-h-12 items-center pr-4 font-semibold text-accent">{w.back(back)}</button>{right}</div>
          <h1 className="text-2xl leading-tight font-bold break-words">{title}</h1>
          {sub && <p className="mt-1 text-muted">{sub}</p>}
          <div className="mt-4 space-y-6">{children}</div>
        </div>
      </div>
      {footer && <div className="border-t border-line px-4 pt-3 pb-3"><div className="mx-auto max-w-2xl">{footer}</div></div>}
    </div>
  );
}

const MARK: Record<Level, string> = { strong: 'var(--color-done)', close: 'var(--color-notice)', work: 'var(--color-danger)' };
/** Level in words with a coloured dot, so colour never stands alone. */
export function LevelTag({ score }: { score: number }) {
  const l = levelOf(score);
  return <span className="inline-flex items-center gap-1.5 text-sm text-muted"><span aria-hidden className="size-2.5 rounded-full" style={{ background: MARK[l] }} />{w.level[l]}</span>;
}
export function Meter({ score }: { score: number }) {
  return <div aria-hidden className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full" style={{ width: `${score}%`, background: MARK[levelOf(score)] }} /></div>;
}
/** One score as a ring. Decoration: the number stands next to it. */
export function Ring({ score }: { score: number }) {
  return <svg aria-hidden viewBox="0 0 40 40" className="size-12 shrink-0 -rotate-90" fill="none" strokeWidth={4.5}><circle cx={20} cy={20} r={17} stroke="var(--color-line)" /><circle cx={20} cy={20} r={17} pathLength={100} strokeDasharray={`${score} 100`} stroke={MARK[levelOf(score)]} /></svg>;
}
export function BigScore({ score }: { score: number }) {
  return (
    <div className="flex items-center gap-4">
      <p className="font-display text-6xl font-bold tabular-nums" aria-label={w.points(score)}>{score}</p>
      <div className="min-w-0 flex-1"><Meter score={score} /><p className="mt-2"><LevelTag score={score} /></p></div>
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-surface p-4 ${className}`}>{children}</section>;
}
export function Steps({ list }: { list: string[] }) {
  return <ol className="space-y-2">{list.map((s, i) => <li key={s} className="flex gap-3"><span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-bold">{i + 1}</span><span className="pt-0.5">{s}</span></li>)}</ol>;
}

/** Address of a stored picture or video while the component is on screen. */
export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
export function Poster({ blob, className = '' }: { blob?: Blob; className?: string }) {
  const url = useBlobUrl(useMemo(() => blob, [blob]));
  return <span aria-hidden className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-2 text-muted ${className}`}>{url ? <img src={url} alt="" className="size-full object-cover" /> : <Icon name="video" />}</span>;
}
