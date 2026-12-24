import { useEffect, useMemo, useState } from 'react';
import { useWakeLock } from '../cues/useWakeLock';
import { useSettings } from '../data/settings';
import { language, t } from '../i18n';
import { tvScreenEn } from '../i18n/tvScreen.en';
import { config } from '../config';
import { useDialog } from '../ui/useDialog';
import { useTv } from './airplay';
import { TV_DEFAULTS } from './protocol';
import { SceneView } from './SceneView';
import { useShow } from './show';
import './scene.css';

/** Add Polish here together with src/core/i18n/core.pl.ts. */
const words = { en: tvScreenEn, pl: tvScreenEn };

/** The big-screen view on this phone, for mirroring: the same picture the TV page shows, over the whole screen. */
export function BigScreen() {
  const on = useTv((s) => s.bigScreen);
  const show = useShow((s) => s.show);
  // Leaving the screen that is shown ends the view as well.
  useEffect(() => { if (on && !show) close(); }, [on, show]);
  if (!on || !show) return null;
  return <Full />;
}

const close = () => useTv.setState({ bigScreen: false });

function Full() {
  const { show, actions } = useShow();
  const { tvDisplay } = useSettings();
  const w = useMemo(() => words[language()](config().name), []);
  const [now, setNow] = useState(() => Date.now());
  const [u, setU] = useState(10);
  const ref = useDialog(close);
  useWakeLock(true);
  useEffect(() => {
    const size = () => { const { innerWidth: x, innerHeight: y } = window; setU(x > y ? Math.min(y, (x * 9) / 16) / 54 : x / 36); };
    size();
    window.addEventListener('resize', size);
    const tick = setInterval(() => setNow(Date.now()), 100);
    return () => { window.removeEventListener('resize', size); clearInterval(tick); };
  }, []);
  if (!show) return null;
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t.tv.bigOn} className="fixed inset-0 z-40 flex flex-col bg-bg">
      <div className="tv min-h-0 flex-1" style={{ '--u': `${u}px` } as React.CSSProperties}>
        <SceneView scene={{ ...show, display: { ...TV_DEFAULTS, ...tvDisplay }, beeps: 0, sound: false }} now={now} w={w} />
      </div>
      <div className="pb-safe flex flex-wrap items-center gap-2 border-t border-line px-4 pt-2">
        {actions.map((a, i) => <button key={a.id} onClick={a.run} className={`min-h-12 rounded-xl px-5 font-bold ${i === 0 ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{a.label}</button>)}
        <span className="min-w-0 flex-1 text-sm text-muted sideways:hidden">{t.tv.turn}</span>
        <button onClick={close} className="min-h-12 rounded-xl px-5 font-semibold text-accent">{t.tv.exit}</button>
      </div>
    </div>
  );
}
