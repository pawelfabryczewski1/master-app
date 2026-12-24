import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { config } from '../config';
import { settings, updateSettings } from '../data/settings';
import { t } from '../i18n';
import { Icon } from '../ui/Icon';
import { canAirPlay, isAppleDevice, tvPlayer, useTv } from './airplay';
import { useTvLink } from './link/phone';
import { useShow } from './show';
import { TvSheet } from './TvSheet';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * For a module's screen. Only there when something can be shown on a TV: a video that a TV can fetch, or
 * a show for the big screen. The first tap explains the ways; after that, someone who sends videos gets
 * iPhone's own list of TVs straight away.
 */
export function AirPlayButton({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const { status, found, canStream, tried } = useTv();
  const screen = useTvLink((s) => s.status === 'on');
  const show = useShow((s) => !!s.show);
  useEffect(() => (canAirPlay() ? tvPlayer.watch() : undefined), []);
  const on = status === 'on' || screen;
  if (!config().features.tv || (!on && !show && !(canStream && isAppleDevice()))) return null;
  const tap = () => {
    const { tv } = settings();
    // After a try that brought no video, the sheet with its hint comes first.
    if (!on && !tried && tv?.way === 'stream' && canStream && found !== 'no' && tvPlayer.pick()) return;
    setOpen(true);
    if (!tv?.introSeen) void updateSettings({ tv: { ...tv, introSeen: true } });
  };
  return (
    <>
      <button aria-pressed={on} type="button" onClick={(e) => { stop(e); tap(); }} onPointerDown={stop} aria-label={on ? t.tv.buttonOn : canStream && isAppleDevice() ? t.tv.button : t.tv.buttonPlain}
        className={`flex size-12 shrink-0 items-center justify-center rounded-full ${on ? 'bg-accent text-on-accent' : ''} ${className}`}>
        <Icon name="airplay" />
      </button>
      {/* In the body: a blurred header would otherwise trap the sheet. Taps in it must not reach the page behind. */}
      {open && createPortal(<div onClick={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}><TvSheet onClose={() => setOpen(false)} /></div>, document.body)}
    </>
  );
}
