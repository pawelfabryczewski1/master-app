import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type Ref } from 'react';
import { Icon } from '../../core/ui/Icon';
import type { Vec } from '../analysis/motion';
import { BONES, point, POINTS, untangle, type Track } from '../analysis/track';
import { readyVideo, seek } from '../analysis/video';
import { w } from '../texts';

export interface ReplayHandle { go: (t: number) => void; time: () => number }
export interface Spot extends Vec { color?: string }

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();

/** Body lines of one picture. Used by the replay and while a clip is analysed. */
export const drawBody = (g: CanvasRenderingContext2D, p: number[], width: number, height: number, color = 'accent') =>
  drawLines(g, Array.from({ length: POINTS }, (_, i) => { const q = point(p, i); return { x: q.x * width, y: q.y * height, v: q.v }; }), Math.max(2, Math.min(width, height) / 130), color);

/** The same from points in pixels of the canvas. */
export function drawLines(g: CanvasRenderingContext2D, points: { x: number; y: number; v: number }[], line: number, color: string) {
  const at = (i: number) => points[i];
  const paint = (color: string, w_: number) => {
    g.strokeStyle = color; g.lineWidth = w_; g.lineCap = 'round';
    for (const [a, b] of BONES) {
      const [q, r] = [at(a), at(b)];
      if (Math.min(q.v, r.v) < 0.25) continue;
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(r.x, r.y); g.stroke();
    }
  };
  // A dark edge keeps the lines visible on grass, sky and shirts.
  paint('rgba(0,0,0,.55)', line * 2.2);
  paint(css(color), line);
}

/**
 * The clip with body lines, picture by picture. `onTap`: marking something, with a magnifier under the finger.
 * Without a video (after a backup came back on another phone) the lines alone are shown.
 */
export function Replay({ blob, track, fps = 30, hit, onTime, onTap, spots, handle, simple, bare, mirror, color, over }: {
  blob?: Blob; track?: Track; fps?: number;
  /** Seconds of the video; the clock counts from here. */
  hit?: number;
  onTime?: (t: number) => void;
  onTap?: (p: Vec, t: number) => void;
  spots?: Spot[];
  handle?: Ref<ReplayHandle>;
  /** Only the slider, for finding a moment. */
  simple?: boolean;
  /** Only the picture: something else moves it. */
  bare?: boolean;
  mirror?: boolean;
  /** Colour of the lines. */
  color?: string;
  /** Draws more on top. Gets the time and the factor from pixels of the video to the canvas. */
  over?: (g: CanvasRenderingContext2D, t: number, scale: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState<string>();
  const [size, setSize] = useState(track ? { w: track.width, h: track.height } : { w: 16, h: 9 });
  const [range, setRange] = useState<[number, number]>(() => (track?.frames.length ? [track.frames[0].t, track.frames.at(-1)!.t] : [0, 0]));
  const [t, setT] = useState(bare && hit !== undefined ? hit : range[0]);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.25);
  const [lines, setLines] = useState(true);
  const [failed, setFailed] = useState(false);
  const [finger, setFinger] = useState<Vec>();
  const frames = useMemo(() => (track ? untangle(track.frames) : []), [track]);
  const now = useRef(t);
  const wanted = useRef<number>(undefined);
  const busy = useRef(false);
  const tell = useRef(onTime);
  useLayoutEffect(() => { tell.current = onTime; });

  const show = useCallback((x: number) => { now.current = x; setT(x); tell.current?.(x); }, []);

  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  /** Only the newest wish counts, so dragging the slider never lags behind. */
  const go = useCallback(async (x: number) => {
    video.current?.pause();
    setPlaying(false);
    show(x);
    wanted.current = x;
    if (busy.current || !video.current?.src) return;
    busy.current = true;
    try {
      while (wanted.current !== undefined) {
        const to = wanted.current;
        wanted.current = undefined;
        await seek(video.current, to);
      }
    } catch { /* the next wish tries again */ } finally { busy.current = false; }
    paint.current();
  }, [show]);
  useImperativeHandle(handle, () => ({ go: (x) => void go(x), time: () => now.current }), [go]);

  const loaded = async () => {
    const v = video.current;
    if (!v) return;
    try {
      await readyVideo(v);
      setSize({ w: v.videoWidth, h: v.videoHeight });
      const r: [number, number] = track?.frames.length ? [track.frames[0].t, track.frames.at(-1)!.t] : [0, Math.max(0, v.duration - 0.02)];
      setRange(r);
      void go(hit ?? r[0] + (r[1] - r[0]) / 2);
    } catch { setFailed(true); }
  };

  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const v = video.current;
    let before = performance.now();
    if (v?.src) { v.playbackRate = rate; void v.play().catch(() => setPlaying(false)); }
    const tick = (time: number) => {
      const x = v?.src ? v.currentTime : now.current + ((time - before) / 1000) * rate;
      before = time;
      if (x >= range[1]) { if (v?.src) v.currentTime = range[0]; show(range[0]); } else show(x);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); v?.pause(); };
  }, [playing, rate, range, show]);

  const paint = useRef(() => {});
  useLayoutEffect(() => {
    paint.current = () => {
      const c = canvas.current;
      if (!c) return;
      const scale = Math.min(1, 1280 / Math.max(size.w, size.h));
      const [cw, ch] = [Math.round(size.w * scale), Math.round(size.h * scale)];
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, cw, ch);
      if (lines && frames.length) {
        const f = frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
        if (f.p && Math.abs(f.t - t) < 0.1) drawBody(g, f.p, cw, ch, color);
      }
      over?.(g, t, scale);
      for (const s of spots ?? []) {
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = cw / 200 + 3; g.beginPath(); g.arc(s.x * cw, s.y * ch, cw / 70, 0, 7); g.stroke();
        g.strokeStyle = css(s.color ?? 'info'); g.lineWidth = cw / 260 + 1; g.stroke();
      }
      if (finger && video.current?.src) {
        const r = Math.min(cw, ch) * 0.2;
        const x = Math.min(cw - r, Math.max(r, finger.x * cw));
        const y = finger.y * ch - r * 1.5 > r ? finger.y * ch - r * 1.5 : finger.y * ch + r * 1.7;
        const part = r / 4;
        g.save();
        g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
        g.fillStyle = '#000'; g.fillRect(x - r, y - r, r * 2, r * 2);
        g.drawImage(video.current, (finger.x * cw - part) / scale, (finger.y * ch - part) / scale, (part * 2) / scale, (part * 2) / scale, x - r, y - r, r * 2, r * 2);
        g.restore();
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x + 14, y); g.moveTo(x, y - 14); g.lineTo(x, y + 14); g.stroke();
      }
    };
    paint.current();
  }, [t, frames, lines, size, spots, finger, color, over]);

  const spot = (e: PointerEvent): Vec => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const step = 1 / (fps || 30);
  const btn = 'flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2 disabled:opacity-40';
  const clock = (hit === undefined ? t : t - hit).toFixed(2);
  if (failed) return <p role="alert" className="rounded-2xl bg-surface p-4 text-danger">{w.film.loadFailed}</p>;
  return (
    <div>
      <div className="relative mx-auto overflow-hidden rounded-2xl bg-surface-2" style={{ transform: mirror ? 'scaleX(-1)' : undefined, aspectRatio: `${size.w} / ${size.h}`, maxWidth: `calc(var(--page-h) * .6 * ${size.w / size.h})` }}>
        {url && <video ref={video} src={url} muted playsInline preload="auto" aria-label={w.clip.replay} onLoadedMetadata={() => void loaded()} onError={() => setFailed(true)} className="absolute inset-0 size-full" />}
        <canvas ref={canvas} className={`absolute inset-0 size-full ${onTap ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
          onPointerDown={(e) => { if (!onTap) return; e.currentTarget.setPointerCapture(e.pointerId); setFinger(spot(e)); }}
          onPointerMove={(e) => { if (finger) setFinger(spot(e)); }}
          onPointerCancel={() => setFinger(undefined)}
          onPointerUp={(e) => { if (!finger || !onTap) return; setFinger(undefined); onTap(spot(e), now.current); }} />
        {!blob && <p style={{ transform: mirror ? 'scaleX(-1)' : undefined }} className="absolute inset-x-0 bottom-0 p-3 text-center text-sm text-muted">{w.clip.noVideo}</p>}
      </div>
      {!bare && <><input type="range" min={range[0]} max={range[1]} step={0.001} value={Math.min(range[1], Math.max(range[0], t))} onChange={(e) => void go(Number(e.target.value))}
        aria-label={w.clip.position} aria-valuetext={w.clip.seconds(clock)} className="mt-2 h-11 w-full accent-[var(--color-accent)]" />
      <div className="flex items-center gap-2">
        <button type="button" className={btn} aria-label={w.clip.earlier} onClick={() => void go(Math.max(range[0], now.current - step))}><Icon name="previous" /></button>
        {!simple && <button type="button" className={btn} aria-label={playing ? w.clip.pause : w.clip.play} onClick={() => setPlaying(!playing)}>{playing ? <span aria-hidden className="flex gap-1.5"><i className="h-5 w-1.5 rounded bg-current" /><i className="h-5 w-1.5 rounded bg-current" /></span> : <Icon name="play" />}</button>}
        <button type="button" className={btn} aria-label={w.clip.later} onClick={() => void go(Math.min(range[1], now.current + step))}><Icon name="next" /></button>
        <span className="min-w-0 flex-1 text-center text-sm whitespace-nowrap text-muted tabular-nums">{clock}</span>
        {!simple && <button type="button" className="min-h-12 rounded-xl bg-surface-2 px-3 font-semibold" aria-label={`${w.clip.rate} ${rate}`} onClick={() => setRate(rate === 0.25 ? 0.5 : rate === 0.5 ? 1 : 0.25)}>{rate === 0.25 ? '¼×' : rate === 0.5 ? '½×' : '1×'}</button>}
        {!simple && track && <button type="button" aria-pressed={lines} onClick={() => setLines(!lines)} className={`min-h-12 rounded-xl px-2.5 text-sm font-semibold ${lines ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{w.clip.lines}</button>}
      </div></>}
    </div>
  );
}
