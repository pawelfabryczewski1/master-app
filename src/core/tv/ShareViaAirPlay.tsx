import { useEffect, useRef, useState } from 'react';
import { useDialog } from '../ui/useDialog';
import { t } from '../i18n';
import { MirrorScene } from './MirrorScene';
import { MirroringSwitch } from './Mirroring';

/**
 * Screen Mirroring belongs to iPhone's Control Center: an app can only explain it, not start it or see it.
 * All five steps at a glance, or one at a time with a picture each.
 */
export function ShareViaAirPlay({ onClose, at }: { onClose: () => void; at?: 'disconnect' }) {
  /** Step of the tutorial; undefined = the overview. */
  const [step, setStep] = useState<number>();
  const disconnect = useRef<HTMLElement>(null);
  useEffect(() => { if (at === 'disconnect') disconnect.current?.scrollIntoView({ block: 'start' }); }, [at]);
  const dialog = useDialog(onClose);
  const steps = t.tv.steps;
  const last = step === steps.length - 1;
  return (
    <div ref={dialog} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col justify-end bg-scrim/60 min-[600px]:justify-center min-[600px]:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={t.tv.shareTitle}>
      <div className="pb-safe mx-auto flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-surface min-[600px]:max-h-full min-[600px]:rounded-3xl sideways:max-w-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between gap-2 py-2 pr-2 pl-5">
          <h2 className="font-display text-2xl">{t.tv.shareTitle}</h2>
          <button onClick={onClose} aria-label={t.tv.close} className="size-12 shrink-0 rounded-full bg-surface-2 text-lg">✕</button>
        </div>
        {step !== undefined ? (
          <>
            <div className="min-h-0 overflow-y-auto px-5 sideways:grid sideways:grid-cols-2 sideways:items-center sideways:gap-5">
              <div className="rounded-2xl bg-bg px-4 pt-4"><MirrorScene step={step} /></div>
              <div className="py-4 sideways:py-0" aria-live="polite">
                <p className="font-semibold text-accent">{t.tv.stepOf(step + 1, steps.length)}</p>
                <p className="mt-1 text-xl leading-snug font-bold">{steps[step]}</p>
                <p className="mt-2 min-h-12 text-muted">{t.tv.stepHelp[step]}</p>
              </div>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-3 px-5 pt-2 pb-3">
              <button onClick={() => setStep(step ? step - 1 : undefined)} className="min-h-14 rounded-2xl bg-surface-2 font-semibold">{t.tv.back}</button>
              <button onClick={() => (last ? setStep(undefined) : setStep(step + 1))} className="min-h-14 rounded-2xl bg-accent font-bold text-on-accent">{last ? t.tv.finish : t.tv.next}</button>
            </div>
          </>
        ) : (
          <div className="min-h-0 overflow-y-auto px-5 pb-4 sideways:grid sideways:grid-cols-2 sideways:gap-5">
            <div className="sideways:sticky sideways:top-0 sideways:self-start">
              <div className="rounded-2xl bg-bg px-4 pt-4"><MirrorScene /></div>
              <button onClick={() => setStep(0)} className="mt-3 min-h-12 w-full rounded-xl bg-surface-2 font-semibold">{t.tv.tutorial}</button>
            </div>
            <div className="space-y-5">
              <ol className="mt-4 space-y-3 sideways:mt-0">
                {steps.map((s, i) => (
                  <li key={s} className="flex gap-3">
                    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] font-bold text-on-accent">{i + 1}</span>
                    <span className="pt-0.5 text-[17px] leading-snug">{s}</span>
                  </li>
                ))}
              </ol>
              <p className="text-muted">{t.tv.system} {t.tv.homeButton}</p>
              <section ref={disconnect}><h3 className="font-bold">{t.tv.disconnectTitle}</h3><p>{t.tv.stop}</p></section>
              <section><h3 className="font-bold">{t.tv.returnTitle}</h3><p>{t.tv.returnBody}</p></section>
              <section><h3 className="font-bold">{t.tv.seenTitle}</h3><p>{t.tv.seenBody}</p></section>
              <MirroringSwitch />
              <details className="rounded-2xl bg-surface-2 px-4">
                <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t.tv.helpTitle}</summary>
                <ul className="list-disc space-y-1.5 pb-3 pl-5">{t.tv.help.map((h) => <li key={h}>{h}</li>)}</ul>
              </details>
              <p className="text-[15px] text-muted">{t.tv.soundNote}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
