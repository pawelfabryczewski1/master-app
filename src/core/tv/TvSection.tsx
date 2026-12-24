import { useState } from 'react';
import { t } from '../i18n';
import { isAppleDevice } from './airplay';
import { useTvLink } from './link/phone';
import { MirroringSwitch } from './Mirroring';
import { ShareViaAirPlay } from './ShareViaAirPlay';
import { TvDisplaySettings, TvScreenSheet } from './TvScreenSheet';

/** Settings, TV and AirPlay: what each way can and can't do, the mirroring guide, and the TV screen. */
export function TvSection() {
  const [open, setOpen] = useState<'mirror' | 'screen'>();
  const linked = useTvLink((s) => s.status === 'on' || s.status === 'lost');
  const mirror = isAppleDevice();
  return (
    <div className="space-y-4 px-4">
      <h3 className="font-semibold">{t.tv.waysTitle}</h3>
      <ol className="space-y-3">
        {t.tv.ways.map((w, i) => (
          <li key={w.title} className="flex gap-3">
            <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[15px] font-bold">{i + 1}</span>
            <span><span className="block font-semibold">{w.title}</span><span className="block text-[15px] text-muted">{w.text}</span></span>
          </li>
        ))}
      </ol>
      <button onClick={() => setOpen('mirror')} className={`min-h-12 w-full rounded-xl font-semibold ${mirror ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{t.tv.shareTitle}</button>
      <button onClick={() => setOpen('screen')} className="min-h-12 w-full rounded-xl bg-surface-2 font-semibold">{linked ? t.tvLink.manage : t.tvLink.title}</button>
      <MirroringSwitch />
      <h3 className="pt-2 font-semibold">{t.tvLink.onTv}</h3>
      <TvDisplaySettings />
      {open === 'mirror' && <ShareViaAirPlay onClose={() => setOpen(undefined)} />}
      {open === 'screen' && <TvScreenSheet onClose={() => setOpen(undefined)} />}
    </div>
  );
}
