import { useEffect } from 'react';
import { useSettings } from '../data/settings';
import { phoneLink } from './link/phone';
import { TV_DEFAULTS } from './protocol';
import { useShow } from './show';

/** Mounted once in the app: keeps the TV screen in step with what is open here. */
export function TvHost() {
  const show = useShow((s) => s.show);
  const { tvDisplay, sound, countdownBeeps } = useSettings();
  const open = !!show;

  // Goes back to the TV used last as soon as there is something to show.
  useEffect(() => { if (open) phoneLink().resume(); }, [open]);
  useEffect(() => {
    const display = { ...TV_DEFAULTS, ...tvDisplay };
    const beepThere = sound && display.audio !== 'phone';
    phoneLink().show({ mode: 'idle', ...show, display, sound: beepThere, beeps: beepThere ? countdownBeeps : 0 });
  }, [show, tvDisplay, sound, countdownBeeps]);
  useEffect(() => {
    const wake = () => { if (document.visibilityState === 'visible') phoneLink().wake(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); };
  }, []);
  return null;
}
