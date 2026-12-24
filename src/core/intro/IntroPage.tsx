import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogoLockup } from '../brand/Logo';
import { config } from '../config';
import { Icon, type IconName } from '../ui/Icon';
import { markIntroSeen, whenSplashDone } from '../launch/prefs';
import { t } from '../i18n';
import { introFile, shouldTryVideo } from './introMedia';
import { closeIntro } from './introState';

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** Soft accent glow behind everything (full screen). */
function Glow() {
  return (
    <div className="intro-drift absolute -inset-1/4 opacity-60" aria-hidden
      style={{ background: 'radial-gradient(40% 30% at 50% 30%, color-mix(in srgb, var(--color-accent) 38%, transparent), transparent 70%), radial-gradient(30% 24% at 78% 70%, color-mix(in srgb, var(--color-info) 22%, transparent), transparent 70%)' }} />
  );
}

/** Rings pulsing out from a target: the picture whenever there is no video. */
function MotionGraphic() {
  return (
    <svg className="intro-graphic aspect-square h-full max-h-[min(78vw,440px)] w-auto overflow-visible" viewBox="40 40 120 120" fill="none" aria-hidden>
      {[0, 0.6, 1.2, 1.8].map((d) => (
        <circle key={d} className="intro-ring" cx="100" cy="100" r="80" stroke="var(--color-accent)" strokeWidth="1.2" style={{ '--d': `${d}s` } as CSSProperties} />
      ))}
      <circle cx="100" cy="100" r="40" stroke="var(--color-line)" strokeWidth="5" />
      <circle cx="100" cy="100" r="40" stroke="var(--color-accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray="251.3" strokeDashoffset="80" transform="rotate(-90 100 100)" />
      <circle cx="100" cy="100" r="22" stroke="var(--color-text)" strokeWidth="4" />
      <circle cx="100" cy="100" r="7" fill="var(--color-accent)" />
    </svg>
  );
}

/** Muted looping clip, loaded only after the splash and only on a decent connection. */
function BackgroundVideo({ onPlaying }: { onPlaying: (on: boolean) => void }) {
  const video = config().introVideo;
  const [load, setLoad] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!shouldTryVideo(video, navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }, reducedMotion())) return;
    return whenSplashDone(() => {
      const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
      if (idle) idle(() => setLoad(true)); else setTimeout(() => setLoad(true), 200);
    });
  }, [video]);
  // React sets `muted` only as a property, but iPhone Safari checks the attribute before it allows
  // autoplay, so set both and start playback by hand. If autoplay is still refused (Low Power Mode),
  // the poster shows instead of a blank screen.
  const ref = useCallback((v: HTMLVideoElement | null) => {
    if (!v) return;
    v.muted = true;
    v.setAttribute('muted', '');
    void v.play().catch(() => undefined);
  }, []);
  if (!load || !video) return null;
  const show = () => { setPlaying(true); onPlaying(true); };
  return (
    <video ref={ref} className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${playing ? 'opacity-100' : 'opacity-0'}`}
      autoPlay muted loop playsInline preload="auto" poster={introFile(video.poster)} aria-hidden
      onLoadedData={show} onPlaying={show} onError={() => { setPlaying(false); onPlaying(false); }}>
      {/* H.264 first: every browser plays it, while some iPhones pick WebM and then fail to decode it. */}
      <source src={introFile(video.mp4)} type="video/mp4" />
      {video.webm && <source src={introFile(video.webm)} type="video/webm" />}
    </video>
  );
}

export function IntroPage({ signedIn = true }: { signedIn?: boolean }) {
  const navigate = useNavigate();
  const [go, setGo] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    markIntroSeen();
    return whenSplashDone(() => { setGo(true); dialogRef.current?.focus({ preventScroll: true }); });
  }, []);

  const close = (to?: string) => {
    if (leaving) return;
    setLeaving(true);
    if (to) navigate(to);
    setTimeout(closeIntro, reducedMotion() ? 0 : 200);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="intro-title"
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-bg text-text outline-none ${go ? 'intro-go' : ''} ${leaving ? 'intro-out' : ''}`}>
      <Glow />
      <BackgroundVideo onPlaying={setVideoOn} />
      {/* Readability: dark at the bottom where the text sits. */}
      <div className="absolute inset-0" aria-hidden
        style={{ background: 'linear-gradient(to bottom, color-mix(in srgb, var(--color-bg) 35%, transparent) 0%, transparent 30%, color-mix(in srgb, var(--color-bg) 75%, transparent) 55%, var(--color-bg) 85%)' }} />

      <button onClick={() => close()} aria-label={t.intro.close}
        className="absolute right-3 top-[max(env(safe-area-inset-top),12px)] z-10 flex size-14 items-center justify-center rounded-full bg-surface/70 text-text backdrop-blur focus-visible:outline-3 focus-visible:outline-accent">
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>

      {/* Takes the space left above the text, so the graphic never sits under it. */}
      <div className="intro-room relative flex min-h-0 flex-1 items-center justify-center px-6 pt-[max(env(safe-area-inset-top),64px)] pb-2 sideways:hidden">
        {/* Fallback whenever the clip is off, slow, offline or not cached. */}
        <div className={`h-full transition-opacity duration-700 ${videoOn ? 'opacity-0' : ''}`}><MotionGraphic /></div>
      </div>

      <div className="relative mx-auto flex w-full max-w-xl flex-col gap-5 px-6 pb-[max(env(safe-area-inset-bottom),24px)] sideways:my-auto sideways:grid sideways:max-w-4xl sideways:grid-cols-2 sideways:gap-x-10 sideways:px-[max(env(safe-area-inset-left),64px)]">
        <div className="intro-in sideways:col-start-1" style={delay(0)}><LogoLockup height={44} /></div>
        <h1 id="intro-title" className="intro-in font-display text-[clamp(2.1rem,9vw,3.4rem)] font-bold leading-[1.02] tracking-tight sideways:col-start-1 sideways:text-4xl" style={delay(90)}>
          {t.app.tagline}
        </h1>
        <ul className="flex flex-col gap-3 sideways:col-start-2 sideways:row-span-3 sideways:row-start-1 sideways:self-center">
          {t.app.highlights.map((h, i) => (
            <li key={h.title} className="intro-in flex items-center gap-3" style={delay(220 + i * 90)}>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Icon name={h.icon as IconName} /></span>
              <div className="min-w-0">
                <div className="font-semibold leading-tight">{h.title}</div>
                <div className="text-sm text-muted">{h.text}</div>
              </div>
            </li>
          ))}
        </ul>
        <button onClick={() => close('/')}
          className="intro-in mt-2 min-h-14 sideways:col-start-1 w-full rounded-2xl bg-accent text-lg font-bold text-on-accent active:scale-[.98]" style={delay(520)}>
          {signedIn ? t.app.start : t.access.signIn}
        </button>
      </div>
    </div>
  );
}
