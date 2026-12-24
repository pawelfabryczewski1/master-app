import { useState } from 'react';
import { settings, updateSettings } from '../data/settings';
import { t } from '../i18n';
import { Sheet } from '../ui/Sheet';
import { canAirPlay, isAppleDevice, tvPlayer, useTv } from './airplay';
import { useTvLink } from './link/phone';
import { ShareViaAirPlay } from './ShareViaAirPlay';
import { useShow } from './show';
import { TvScreenSheet } from './TvScreenSheet';

function Way({ title, body, note, action, onClick, strong }: { title: string; body: string; note?: string; action: string; onClick?: () => void; strong?: boolean }) {
  return (
    <section className="mb-3 rounded-2xl bg-surface-2 p-4">
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="mt-1 text-muted">{body}</p>
      {note && <p className="mt-2 font-semibold text-notice">{note}</p>}
      {onClick && <button onClick={onClick} className={`mt-3 min-h-12 w-full rounded-xl px-4 font-bold ${strong ? 'bg-accent text-on-accent' : 'border border-line bg-surface'}`}>{action}</button>}
    </section>
  );
}

/** The ways to a TV, the state of the connection, and what to do when no TV is found. */
export function TvSheet({ onClose }: { onClose: () => void }) {
  const { status, found, canStream, tried } = useTv();
  const link = useTvLink((s) => s.status);
  const show = useShow((s) => !!s.show);
  const linked = link === 'on' || link === 'lost';
  const [firstTime] = useState(!settings().tv?.way);
  const [guide, setGuide] = useState(false);
  // Nothing to choose: go straight to the one that is in use, or the only one there is.
  const [screen, setScreen] = useState(show && (linked || !isAppleDevice()));
  const on = status === 'on';
  const keep = (way: 'stream' | 'mirror' | 'screen') => void updateSettings({ tv: { introSeen: true, way } });
  const pick = () => { if (tvPlayer.pick()) { keep('stream'); onClose(); } };

  if (screen) return <TvScreenSheet onClose={onClose} />;
  if (guide) return <ShareViaAirPlay onClose={onClose} />;
  const problem = !canAirPlay() ? t.tv.noAirPlay : !canStream ? t.tv.noVideo : found === 'no' ? t.tv.none : undefined;
  const hint = !problem && tried ? t.tv.soundOnly : undefined;
  return (
    <Sheet title={t.tv.title} onClose={onClose}>
      {firstTime && !on && <p className="-mt-1 mb-3 text-muted">{t.tv.intro}</p>}
      {on ? <Way title={t.tv.onTitle} body={canStream ? t.tv.onBody : t.tv.onCard} action={t.tv.change} onClick={pick} strong />
        : <Way title={t.tv.streamTitle} body={t.tv.streamBody} note={problem ?? hint} action={found === 'no' ? t.tv.lookAgain : t.tv.streamAction} onClick={canAirPlay() && canStream ? pick : undefined} strong={!problem} />}
      {!on && <Way title={t.tv.mirrorTitle} body={t.tv.mirrorBody} action={t.tv.mirrorAction} onClick={() => { keep('mirror'); setGuide(true); }} strong={!!problem} />}
      {show && !on && <Way title={t.tv.bigOn} body={t.tv.bigHelp} action={t.tv.bigOpen} onClick={() => { useTv.setState({ bigScreen: true }); onClose(); }} />}
      {show && !on && <Way title={t.tvLink.title} body={t.tvLink.way} action={linked ? t.tvLink.manage : t.tvLink.wayAction} onClick={() => { keep('screen'); setScreen(true); }} />}
      <button onClick={onClose} className="mb-3 min-h-12 w-full rounded-xl font-semibold text-accent">{t.tv.close}</button>
    </Sheet>
  );
}
