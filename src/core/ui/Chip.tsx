import type { ReactNode } from 'react';

export function Chip({ active, disabled, onClick, children }: { active?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap rounded-full border px-4 min-h-11 text-[15px] font-medium transition-colors disabled:opacity-40 ${
        active ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-text'
      }`}
    >
      {children}
    </button>
  );
}

export function Tag({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return (
    <span className={`inline-block rounded-md px-2 py-1 text-[13px] ${strong ? 'bg-surface-2 text-text font-semibold' : 'bg-surface text-muted'}`}>
      {children}
    </span>
  );
}
