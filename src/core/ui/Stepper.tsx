interface Props {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  format?: (v: number) => string;
  compact?: boolean;
  /** Smallest: two of them side by side in a narrow column. */
  tight?: boolean;
}

/** Big +/- control that is easy to hit. */
export function Stepper({ label, value, onChange, step = 1, min = 0, max = 9999, format = String, tight, compact = tight }: Props) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  const btn = `flex items-center justify-center rounded-xl bg-surface-2 text-2xl font-bold active:bg-line disabled:opacity-30 ${tight ? 'h-11 w-8 @min-[690px]:w-11' : compact ? 'size-11' : 'size-12'}`;
  return (
    <div className={`flex items-center gap-2 ${tight ? '!gap-0' : compact ? 'max-[359px]:gap-0' : ''}`}>
      {!compact && <span className="min-w-0 flex-1 text-[15px] text-muted">{label}</span>}
      <button type="button" className={btn} onClick={() => set(value - step)} disabled={value <= min} aria-label={`${label} minus ${step}`}>−</button>
      <span className={`text-center text-lg font-semibold tabular-nums ${tight ? 'min-w-10 text-[15px]' : compact ? 'min-w-14' : 'min-w-20'}`} aria-live="polite" aria-label={label}>{format(value)}</span>
      <button type="button" className={btn} onClick={() => set(value + step)} disabled={value >= max} aria-label={`${label} plus ${step}`}>+</button>
    </div>
  );
}

export const secs = (v: number) => (v >= 60 && v % 60 === 0 ? `${v / 60} min` : v >= 60 ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : `${v} s`);
