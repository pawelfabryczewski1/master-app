import { useEffect, useRef } from 'react';

/**
 * Runs `flush` when a page with autosave closes, and also when the app goes to the background or is
 * closed: a phone may end the app right after that, before a waiting save has run. `leaving` is true
 * then, because even a save that starts at once may be cut off.
 */
export function useFlushOnLeave(flush: (leaving: boolean) => void) {
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const run = () => latest.current(true);
    const onHide = () => { if (document.visibilityState === 'hidden') run(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', run);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', run);
      latest.current(false);
    };
  }, []);
}
