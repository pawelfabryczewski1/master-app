import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type Ref } from 'react';
import { Icon } from '../../core/ui/Icon';
import type { Vec } from '../analysis/motion';
import { BONES, point, POINTS, untangle, type Track } from '../analysis/track';
import { hasPicture, readyVideo, seek, wake } from '../analysis/video';
import { w } from '../texts';

export interface ReplayHandle { go: (t: number) => void; time: () => number }
export interface Spot extends Vec { color?: string }
/** Marking a place: the picture is enlarged and moves under a ring that stays in the middle, so no finger is in the way. */
export interface Aim {
  /** A new one starts a new mark. */
  id: string;
  /** Where to look first. */
  start: Vec;
  done: (p: Vec, t: number) => void;
}
const [NEAREST, FURTHEST, CLOSER] = [9, 1, 1.5];
/** The enlarged picture, in pixels of the canvas. */
const [AIM_W, AIM_H] = [1080, 810];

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
 * The clip with body lines, picture by picture. `aim`: marking something.
 * Without a video (after a backup came back on another phone) the lines alone are shown.
 */
export function Replay({ blob, track, fps = 30, hit, onTime, aim, spots, handle, simple, bare, mirror, color, over }: {
  blob?: Blob; track?: Track; fps?: number;
  /** Seconds of the video; the clock counts from here. */
  hit?: number;
  onTime?: (t: number) => void;
  aim?: Aim;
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
  /** The video is there, but the browser wants a tap before it shows anything. */
  const [blank, setBlank] = useState(false);
  const [centre, setCentre] = useState<Vec>({ x: 0.5, y: 0.5 });
  const [zoom, setZoom] = useState(3);
  const drag = useRef<{ x: number; y: number; from: Vec; moved: boolean }>(undefined);
  const visible = useRef(false);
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
        if (!visible.current) {
          visible.current = hasPicture(video.current);
          if (!visible.current && await wake(video.current)) { await seek(video.current, to); visible.current = hasPicture(video.current); }
          setBlank(!visible.current);
        }
        paint.current();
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
  // Some browsers don't even open the video without a tap.
  useEffect(() => {
    if (!url) return;
    const timer = setTimeout(() => { if (!visible.current && (video.current?.readyState ?? 0) < 2) setBlank(true); }, 4000);
    return () => clearTimeout(timer);
  }, [url]);
  const reveal = async () => { if (video.current && await wake(video.current)) await go(now.current); };

  // A new mark starts at the place where the thing most likely is.
  const [aimed, setAimed] = useState<string>();
  if (aim?.id !== aimed) { setAimed(aim?.id); if (aim) setCentre(aim.start); }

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
      // Enlarged: `scale` is pixels of the canvas for one of the video.
      const scale = aim ? Math.min(AIM_W / size.w, AIM_H / size.h) * zoom : Math.min(1, 1280 / Math.max(size.w, size.h));
      const [cw, ch] = aim ? [AIM_W, AIM_H] : [Math.round(size.w * scale), Math.round(size.h * scale)];
      const [pw, ph] = [size.w * scale, size.h * scale];
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const g = c.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cw, ch);
      // Hides the video itself, which lies below and isn't enlarged.
      if (aim) { g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch); g.setTransform(1, 0, 0, 1, cw / 2 - centre.x * pw, ch / 2 - centre.y * ph); }
      // The picture comes from here and not from the video element, which some browsers leave empty.
      if (visible.current && video.current) g.drawImage(video.current, 0, 0, pw, ph);
      if (lines && frames.length && !aim) {
        const f = frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
        if (f.p && Math.abs(f.t - t) < 0.1) drawBody(g, f.p, cw, ch, color);
      }
      over?.(g, t, scale);
      for (const s of spots ?? []) {
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = cw / 200 + 3; g.beginPath(); g.arc(s.x * pw, s.y * ph, cw / 70, 0, 7); g.stroke();
        g.strokeStyle = css(s.color ?? 'info'); g.lineWidth = cw / 260 + 1; g.stroke();
      }
      if (aim) {
        g.setTransform(1, 0, 0, 1, cw / 2, ch / 2);
        for (const [color, width] of [['rgba(0,0,0,.6)', 12], [css('accent'), 6]] as const) {
          g.strokeStyle = color; g.lineWidth = width;
          g.beginPath(); g.arc(0, 0, 90, 0, 7); g.stroke();
          g.beginPath(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x * 90, y * 90); g.lineTo(x * 130, y * 130); } g.stroke();
        }
        g.fillStyle = css('accent'); g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
      }
    };
    paint.current();
  }, [t, frames, lines, size, spots, aim, centre, zoom, blank, color, over]);

  const keep = (v: number) => Math.min(1, Math.max(0, v));
  /** Parts of the picture for one pixel of the screen. */
  const part = () => { const r = canvas.current!.getBoundingClientRect(); const px = (AIM_W / r.width) / (Math.min(AIM_W / size.w, AIM_H / size.h) * zoom); return { r, x: px / size.w, y: px / size.h }; };
  const press = (e: PointerEvent) => { if (!aim) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, from: centre, moved: false }; };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (Math.hypot(dx, dy) > 6) d.moved = true;
    if (d.moved) { const p = part(); setCentre({ x: keep(d.from.x - dx * p.x), y: keep(d.from.y - dy * p.y) }); }
  };
  /** A tap brings that place into the ring. */
  const release = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = undefined;
    if (!d || d.moved) return;
    const { r, x, y } = part();
    setCentre({ x: keep(d.from.x + (e.clientX - r.left - r.width / 2) * x), y: keep(d.from.y + (e.clientY - r.top - r.height / 2) * y) });
  };
  const flip = mirror ? '-scale-x-100' : '';
  const step = 1 / (fps || 30);
  const btn = 'flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface-2 disabled:opacity-40';
  const clock = (hit === undefined ? t : t - hit).toFixed(2);
  if (failed) return <p role="alert" className="rounded-2xl bg-surface p-4 text-danger">{w.film.loadFailed}</p>;
  return (
    <div>
      <div className="relative mx-auto overflow-hidden rounded-2xl bg-surface-2" style={aim ? { aspectRatio: `${AIM_W} / ${AIM_H}`, maxWidth: `calc(var(--page-h) * .6 * ${AIM_W / AIM_H})` } : { aspectRatio: `${size.w} / ${size.h}`, maxWidth: `calc(var(--page-h) * .6 * ${size.w / size.h})` }}>
        {url && <video ref={video} src={url} muted playsInline preload="auto" aria-label={w.clip.replay} onLoadedMetadata={() => void loaded()} onError={() => setFailed(true)} className={`absolute inset-0 size-full ${flip}`} />}
        <canvas ref={canvas} className={`absolute inset-0 size-full ${flip} ${aim ? 'cursor-grab touch-none' : 'pointer-events-none'}`} onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={() => { drag.current = undefined; }} />
        {blank && blob && <button type="button" onClick={() => void reveal()} className="absolute inset-0 m-auto flex h-14 w-fit items-center gap-2 rounded-2xl bg-accent px-5 font-bold text-on-accent"><Icon name="play" />{w.clip.showVideo}</button>}
        {aim && <div className="absolute right-2 bottom-2 flex gap-2">{([['−', w.clip.wider, 1 / CLOSER], ['+', w.clip.closer, CLOSER]] as const).map(([sign, name, by]) => <button key={sign} type="button" aria-label={name} onClick={() => setZoom((z) => Math.min(NEAREST, Math.max(FURTHEST, z * by)))} className="size-12 rounded-xl bg-bg/80 text-2xl font-bold">{sign}</button>)}</div>}
        {!blob && <p className="absolute inset-x-0 bottom-0 p-3 text-center text-sm text-muted">{w.clip.noVideo}</p>}
      </div>
      {!bare && <><input type="range" min={range[0]} max={range[1]} step={0.001} value={Math.min(range[1], Math.max(range[0], t))} onChange={(e) => void go(Number(e.target.value))}
        aria-label={w.clip.position} aria-valuetext={w.clip.seconds(clock)} className="mt-2 h-11 w-full accent-[var(--color-accent)]" />
      <div className="flex items-center gap-2">
        <button type="button" className={btn} aria-label={w.clip.earlier} onClick={() => void go(Math.max(range[0], now.current - step))}><Icon name="previous" /></button>
        {!simple && !aim && <button type="button" className={btn} aria-label={playing ? w.clip.pause : w.clip.play} onClick={() => setPlaying(!playing)}>{playing ? <span aria-hidden className="flex gap-1.5"><i className="h-5 w-1.5 rounded bg-current" /><i className="h-5 w-1.5 rounded bg-current" /></span> : <Icon name="play" />}</button>}
        <button type="button" className={btn} aria-label={w.clip.later} onClick={() => void go(Math.min(range[1], now.current + step))}><Icon name="next" /></button>
        <span className="min-w-0 flex-1 text-center text-sm whitespace-nowrap text-muted tabular-nums">{clock}</span>
        {!simple && !aim && <button type="button" className="min-h-12 rounded-xl bg-surface-2 px-3 font-semibold" aria-label={`${w.clip.rate} ${rate}`} onClick={() => setRate(rate === 0.25 ? 0.5 : rate === 0.5 ? 1 : 0.25)}>{rate === 0.25 ? '¼×' : rate === 0.5 ? '½×' : '1×'}</button>}
        {!simple && !aim && track && <button type="button" aria-pressed={lines} onClick={() => setLines(!lines)} className={`min-h-12 rounded-xl px-2.5 text-sm font-semibold ${lines ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{w.clip.lines}</button>}
      </div></>}
      {aim && <button type="button" disabled={blank} onClick={() => aim.done(centre, now.current)} className="mt-3 flex min-h-14 w-full items-center justify-center rounded-2xl bg-accent px-4 text-lg font-bold text-on-accent disabled:opacity-40">{w.clip.ballHere}</button>}
    </div>
  );
}
