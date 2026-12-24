/** One of a few values, side by side. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1 font-semibold">{label}</div>
      <div className="flex gap-1 rounded-xl bg-surface-2 p-1">
        {options.map(([k, text]) => (
          <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k} className={`min-h-11 flex-1 rounded-lg px-1 text-[15px] font-semibold ${value === k ? 'bg-accent text-on-accent' : 'text-muted'}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** On or off, with a line of help. The whole row can be tapped. */
export function Switch({ label, help, on, disabled, onChange }: { label: string; help?: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center gap-3 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{help && <span className="block text-sm text-muted">{help}</span>}</span>
      <span aria-hidden className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 ${on ? 'justify-end bg-accent' : 'justify-start bg-line'}`}><span className={`size-6 rounded-full ${on ? 'bg-on-accent' : 'bg-text'}`} /></span>
    </button>
  );
}
