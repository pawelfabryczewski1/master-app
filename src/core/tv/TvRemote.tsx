import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { AirPlayButton } from './AirPlayButton';
import { useTvLink } from './link/phone';
import { leftMs } from './protocol';
import { useShow } from './show';

/** True while the TV shows the picture and the phone should be its remote. */
export const useRemote = () => useTvLink((s) => (s.status === 'on' || s.status === 'lost') && !s.plain);

/** For a module: the phone as the remote of the TV screen. Large buttons, and the main facts of the show. */
export function TvRemote() {
  const { show, actions } = useShow();
  const lost = useTvLink((s) => s.status === 'lost');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(tick); }, []);
  if (!show) return null;
  const left = leftMs(show.timer, now);
  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex items-center gap-2">
        <p className={`flex-1 font-semibold ${lost ? 'text-notice' : 'text-accent'}`} role="status">{lost ? t.tvLink.lost : t.tv.on}</p>
        <AirPlayButton />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        {show.label && <p className="font-semibold text-muted">{show.label}</p>}
        <h1 className="text-3xl font-bold">{show.heading ?? show.title}</h1>
        {show.value ? <p className="text-6xl font-black tabular-nums">{show.value.text} <span className="text-2xl">{show.value.unit}</span></p>
          : left !== undefined && <p className="text-6xl font-black tabular-nums">{Math.ceil(left / 1000)}</p>}
        {show.next && <p className="mt-3 text-muted">{show.next}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {actions.map((a, i) => <button key={a.id} onClick={a.run} className={`min-h-20 rounded-3xl px-3 text-xl font-bold ${i === 0 ? 'col-span-2 bg-accent text-on-accent' : 'bg-surface-2'}`}>{a.label}</button>)}
      </div>
    </div>
  );
}
