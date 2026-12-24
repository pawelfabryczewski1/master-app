import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { setStreamingAudio } from '../cues/audio';

/**
 * AirPlay for videos, through Safari's own support (WebKit playback targets).
 *
 * One hidden <video> belongs to the TV. The phone keeps playing its own copy, so nothing on the phone
 * depends on the connection: when the TV goes away, the picture and the timer just carry on.
 * The same element is used for every video, because the connection belongs to the element.
 *
 * iPhone gives the TV's picture only to the page's "now playing" video: one that is playing, has a sound
 * track and isn't muted (WebKit, MediaElementSession::canShowControlsManager). Otherwise the TV gets just
 * the sound and shows a music note. So this video is not muted, already plays when the list opens, and is
 * fetched as `?tv`: the published files have a silent sound track (scripts/tv-sound.sh), but an older
 * copy without one may still be in the phone's cache.
 *
 * The TV fetches the file itself, so only files with a public address can be sent: not recordings kept
 * on this device and not pictures. For those the TV shows a card pointing to the iPhone.
 */

interface WebKitVideo extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
}

/** off: not connected. on: Safari reports the video is on a TV. lost: it ended without being asked to. */
export type TvStatus = 'off' | 'on' | 'lost';

interface TvState {
  /** Safari hasn't said yet / a TV is in reach / none is. */
  found: 'unknown' | 'yes' | 'no';
  status: TvStatus;
  /** The list was opened and Safari never reported a video on the TV. */
  tried: boolean;
  /** What is open has a video that a TV can fetch. */
  canStream: boolean;
  /** Big-screen view of what is open (for screen mirroring). */
  bigScreen: boolean;
}

export const useTv = create<TvState>()(() => ({ found: 'unknown', status: 'off', tried: false, canStream: false, bigScreen: false }));

export const canAirPlay = () => typeof HTMLVideoElement !== 'undefined' && 'webkitShowPlaybackTargetPicker' in HTMLVideoElement.prototype;
/** Where the AirPlay button makes sense: Safari with AirPlay, or an iPhone or iPad that can at least mirror. */
export const isAppleDevice = () => canAirPlay() || (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent));

/**
 * Address a TV can fetch a video from: only files published with the app. `?tv` asks for the copy with
 * a sound track.
 */
export function streamUrl(video: string | undefined, pageUrl = location.href): string | null {
  if (!video) return null;
  try {
    const url = new URL(video, pageUrl);
    return /^https?:$/.test(url.protocol) && url.origin === new URL(pageUrl).origin ? `${url.href}?tv` : null;
  } catch { return null; }
}

export interface TvSource { url: string | null; playing: boolean }

/** A picker opened this recently means that a disconnect was the user's own choice. */
const ASKED_MS = 60_000;
/** Leaving a video ends the stream after this long, so another one can take over first. */
const IDLE_MS = 60_000;

export function createTvPlayer(makeVideo: () => WebKitVideo, cardUrl: () => string, onAudio: (streaming: boolean) => void) {
  let video: WebKitVideo | undefined;
  let listeners = 0;
  let askedAt = -Infinity;
  /** The list is open, or was closed a moment ago: the video has to keep playing, silently. */
  let asking = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let audioBack: ReturnType<typeof setTimeout> | undefined;
  /** Opened later wins: a window over a page shows its own video until it closes. */
  const sources: { key: object; src: TvSource }[] = [];
  const failed = new Set<string>();

  const onFound = (e: Event) => useTv.setState({ found: (e as Event & { availability?: string }).availability === 'available' ? 'yes' : 'no' });

  const onTarget = () => {
    const on = !!video?.webkitCurrentPlaybackTargetIsWireless;
    const was = useTv.getState().status;
    if (on === (was === 'on')) return;
    clearTimeout(audioBack);
    asking = false;
    onAudio(on);
    useTv.setState({ tried: false, status: on ? 'on' : Date.now() - askedAt < ASKED_MS ? 'off' : 'lost' });
    sync();
  };

  const get = () => {
    if (video) return video;
    video = makeVideo();
    video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    // Some receivers stop at the end instead of looping.
    video.addEventListener('ended', () => { video!.currentTime = 0; sync(); });
    video.addEventListener('error', () => {
      const url = video!.src;
      // The card failing too means there is nothing to show; the phone carries on by itself.
      if (!url || url === cardUrl() || failed.has(url)) return;
      failed.add(url);
      sync();
    });
    return video;
  };

  /** Brings the TV in line with what is on the phone. */
  function sync() {
    const top = sources.at(-1)?.src;
    const usable = top?.url && !failed.has(top.url) ? top.url : null;
    useTv.setState({ canStream: !!usable });
    clearTimeout(idle);
    if (useTv.getState().status !== 'on') { if (!asking) video?.pause(); return; }
    const v = get();
    if (!top) { v.pause(); idle = setTimeout(stop, IDLE_MS); return; }
    const want = usable ?? cardUrl();
    if (v.src !== want) v.src = want;
    if (top.playing || !usable) void v.play().catch(() => undefined);
    else v.pause();
  }

  /** Ends the stream; Safari then reports the change like any other disconnect. */
  function stop() {
    askedAt = Date.now();
    video?.pause();
    video?.removeAttribute('src');
    video?.load();
  }

  return {
    /** Shows a source on the TV until the returned function is called. */
    show(src: TvSource) {
      const entry = { key: {}, src };
      sources.push(entry);
      sync();
      return {
        update(next: TvSource) { entry.src = next; sync(); },
        remove() { const i = sources.indexOf(entry); if (i >= 0) sources.splice(i, 1); sync(); },
      };
    },
    /** Looks for TVs only while a button is on screen, because searching uses the battery. */
    watch() {
      const v = get();
      if (listeners++ === 0) v.addEventListener('webkitplaybacktargetavailabilitychanged', onFound);
      return () => { if (--listeners === 0) v.removeEventListener('webkitplaybacktargetavailabilitychanged', onFound); };
    },
    /** Safari's own list of TVs. Must run inside a tap. False = there is nothing to send or no AirPlay here. */
    pick(): boolean {
      const v = get();
      const url = sources.at(-1)?.src.url;
      if (!v.webkitShowPlaybackTargetPicker || (useTv.getState().status !== 'on' && !url)) return false;
      if (useTv.getState().status !== 'on') {
        if (v.src !== url) v.src = url!;
        onAudio(true);
        clearTimeout(audioBack);
        asking = true;
        useTv.setState({ tried: true });
        void v.play().catch(() => undefined);
        // Closed without choosing a TV: Safari doesn't tell, so video and sound setting go back by themselves.
        audioBack = setTimeout(() => { asking = false; if (useTv.getState().status !== 'on') { onAudio(false); sync(); } }, ASKED_MS);
      }
      askedAt = Date.now();
      v.webkitShowPlaybackTargetPicker();
      return true;
    },
    stop,
  };
}

function makeVideo(): WebKitVideo {
  const v = document.createElement('video') as WebKitVideo;
  v.setAttribute('x-webkit-airplay', 'allow');
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.loop = true;
  v.preload = 'auto';
  v.tabIndex = -1;
  v.dataset.tv = '';
  v.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.append(v);
  return v;
}

export const tvPlayer = createTvPlayer(makeVideo, () => new URL(`${import.meta.env?.BASE_URL ?? '/'}tv/follow-on-iphone.mp4`, location.href).href, setStreamingAudio);

/** For a module: lets the TV play this video while the calling screen is open. */
export function useAirPlayVideo(video: string | undefined, playing: boolean): void {
  const shown = useRef<ReturnType<typeof tvPlayer.show>>(undefined);
  const url = streamUrl(video);
  const src = useRef<TvSource>({ url, playing });
  useEffect(() => { src.current = { url, playing }; shown.current?.update(src.current); }, [url, playing]);
  useEffect(() => { shown.current = tvPlayer.show(src.current); return () => shown.current?.remove(); }, []);
}
