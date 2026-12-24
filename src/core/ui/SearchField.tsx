import { useRef } from 'react';
import { t } from '../i18n';

/** Search input with its own Clear button. */
export function SearchField({ value, onChange, placeholder, label = placeholder, className = '' }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`relative ${className}`}>
      <input ref={input} type="search" inputMode="search" enterKeyHint="search" autoCorrect="off" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label}
        className="h-12 w-full rounded-xl border border-line bg-surface pr-12 pl-4 text-[17px] placeholder:text-muted sideways:h-11 [&::-webkit-search-cancel-button]:hidden" />
      {value && <button type="button" onClick={() => { onChange(''); input.current?.focus(); }} aria-label={t.ui.clearSearch} className="absolute top-0 right-0 flex size-12 items-center justify-center text-xl text-muted sideways:size-11">✕</button>}
    </div>
  );
}
