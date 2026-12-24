import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { Icon } from './Icon';

export interface MediaSource {
  video?: string;
  /** Shown while the video loads, when it can't play, and when there is no video. */
  picture?: string;
}

/**
 * A silent, looping video or a picture. Falls back from video to picture to a neutral tile, so there is
 * never an empty hole. With reduced motion it stands still until it is asked to play.
 */
export function Media({ source, label, playing = true, className = '' }: { source: MediaSource; label: string; playing?: boolean; className?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [asked, setAsked] = useState(false);
  const el = useRef<HTMLVideoElement>(null);
  const fail = (url: string) => setFailed((f) => [...f, url]);
  const video = source.video && !failed.includes(source.video) ? source.video : undefined;
  const picture = source.picture && !failed.includes(source.picture) ? source.picture : undefined;
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches && !asked;
  const move = playing && !calm;
  useEffect(() => {
    if (!video || !el.current) return;
    if (move) void el.current.play()?.catch(() => undefined);
    else el.current.pause();
  }, [move, video]);
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-surface-2 ${className}`}>
      {video ? <video ref={el} key={video} src={video} poster={picture} aria-label={label} muted loop playsInline preload="metadata" className="size-full object-contain" onError={() => fail(video)} />
        : picture ? <img src={picture} alt={label} loading="lazy" className="size-full object-contain" onError={() => fail(picture)} />
          : <span role="img" aria-label={`${label}: ${t.ui.noMedia}`} className="flex size-full min-h-24 items-center justify-center text-muted"><Icon name="video" className="size-10" /></span>}
      {video && calm && <button type="button" onClick={() => setAsked(true)} aria-label={`${t.ui.play}: ${label}`} className="absolute inset-0 m-auto flex size-16 items-center justify-center rounded-full bg-accent text-2xl text-on-accent"><span aria-hidden>▶</span></button>}
    </div>
  );
}
