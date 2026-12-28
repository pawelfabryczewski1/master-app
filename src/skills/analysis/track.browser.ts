// Finds the body in a clip, picture by picture, on this device. Uses Google's MediaPipe (Apache-2.0); program and
// model are published with the app, so no video and no request goes anywhere else.
// Stay on 0.10.x: from 1.x on, MediaPipe reports usage to Google (a test checks this).
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { CameraWatch, GREY_SIDE, toGrey, type Box, type Grey } from './camera';
import { boxOf, everyone, intoWhole, pieceAround, samePerson, sureness } from './person';
import { LOOK } from './locate';
import { pack, type Frame, type Track } from './track';
import { measureFps, openVideo, poster, seek } from './video';
import { modelPath, program, surface } from './vision.browser';

/** Larger pictures cost time and don't make the points better. */
const LONG_SIDE = 720;
/** More pictures per second than this only for real slow motion around the hit. */
const FPS = 60;
const MOST = 260;
/** For the first look at the whole clip: the most real seconds before and after the mark. */
const FAR = 8;

async function start(canvas: HTMLCanvasElement, people?: number): Promise<PoseLandmarker> {
  const { PoseLandmarker: P } = await import('@mediapipe/tasks-vision');
  // The processor and not the graphics chip: slower, but the same result on every phone.
  return P.createFromOptions(program, {
    canvas,
    baseOptions: { modelAssetPath: modelPath('pose_landmarker_full.task'), delegate: 'CPU' },
    runningMode: people ? 'IMAGE' : 'VIDEO', numPoses: people ?? 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

/** Slow motion has more real pictures per second than needed far from the hit. */
const stepOf = (fps: number, slow: number, length: number) => Math.max(1 / Math.min(fps, FPS * Math.max(1, slow / 2)), length / MOST);

export interface TrackOptions {
  /** Seconds of the video. */
  mark: number;
  /** Real seconds before and after the mark. */
  before: number; after: number; slow: number;
  /** Looks for the hit in a track of the whole clip. When it finds one, that counts instead of the mark. */
  locate?: (track: Track, mark: number) => number | undefined;
  signal: AbortSignal;
  onStart: () => void;
  onFrame: (picture: HTMLCanvasElement, points: number[] | null, done: number) => void;
}
/** `loading`: the program or the model could not be fetched. */
export class LoadError extends Error { name = 'LoadError'; }

export async function trackClip(blob: Blob, o: TrackOptions): Promise<{ track: Track; mark: number; poster?: Blob }> {
  const { video, close } = await openVideo(blob);
  const gl = surface();
  let model: PoseLandmarker | undefined;
  try {
    try { model = await start(gl.canvas); } catch (e) { console.error(e); throw new LoadError(String(e)); }
    o.signal.throwIfAborted();
    o.onStart();
    const fps = await measureFps(video, o.mark - 0.3);
    const f = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * f); canvas.height = Math.round(video.videoHeight * f);
    const g = canvas.getContext('2d', { willReadFrequently: true })!;

    let clock = 0;
    let still: Blob | undefined;
    /** Follows the body from one time to another. The last numbers say which part of the whole work that is. */
    const follow = async (from: number, to: number, step: number, [begin, end]: [number, number], stillAt = Infinity): Promise<Track> => {
      const frames: Frame[] = [];
      let last = -1;
      const base = clock - Math.round(from * 1000) + 1;
      for (let t = from + step / 2; t < to; t += step) {
        o.signal.throwIfAborted();
        const real = await seek(video, t);
        if (real <= last + 1e-4) continue;
        last = real;
        g.drawImage(video, 0, 0, canvas.width, canvas.height);
        // The model wants a time that only goes forward, also when the clip is followed twice.
        clock = Math.max(clock + 1, base + Math.round(real * 1000));
        const found = model!.detectForVideo(canvas, clock).landmarks[0];
        const p = found ? pack(found) : null;
        frames.push({ t: Math.round(real * 1e4) / 1e4, p });
        if (!still && real >= stillAt) still = await poster(video);
        o.onFrame(canvas, p, begin + (end - begin) * (t - from) / (to - from));
        // Lets the page draw and react.
        await new Promise((r) => { setTimeout(r); });
      }
      return { width: video.videoWidth, height: video.videoHeight, fps: Math.round(1 / step), frames };
    };

    const length = video.duration;
    const finest = 1 / Math.min(fps, FPS * Math.max(1, o.slow / 2));
    let mark = o.mark;
    if (o.locate) {
      const [from, to] = [Math.max(0, mark - FAR * o.slow), Math.min(length, mark + FAR * o.slow)];
      mark = o.locate(await follow(from, to, Math.max(finest, o.slow / LOOK), [0, 0.35]), mark) ?? mark;
    }
    const [from, to] = [Math.max(0, mark - o.before * o.slow), Math.min(length, mark + o.after * o.slow)];
    const track = await follow(from, to, stepOf(fps, o.slow, to - from), [o.locate ? 0.35 : 0, 1], mark);
    return { track, mark, poster: still };
  } finally {
    model?.close();
    gl.free();
    close();
  }
}

/** Side of the piece of the picture that the model looks at, in pixels. */
const PIECE = 448;
/** Longest part of a video that is followed when its speed is not known, in seconds. */
const LONGEST = 15;

/** Cuts pieces out of the video and finds the bodies in them. */
function finder(video: HTMLVideoElement, model: PoseLandmarker) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIECE;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const [w, h] = [video.videoWidth, video.videoHeight];
  return (piece: Box): number[][] => {
    g.fillStyle = '#000'; g.fillRect(0, 0, PIECE, PIECE);
    // Only the part inside the picture: Safari draws nothing at all when the source reaches over the edge.
    const [x0, y0] = [Math.max(0, piece.x), Math.max(0, piece.y)];
    const [x1, y1] = [Math.min(1, piece.x + piece.w), Math.min(1, piece.y + piece.h)];
    if (x1 <= x0 || y1 <= y0) return [];
    const [sx, sy] = [PIECE / piece.w, PIECE / piece.h];
    g.drawImage(video, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, (x0 - piece.x) * sx, (y0 - piece.y) * sy, (x1 - x0) * sx, (y1 - y0) * sy);
    return model.detect(canvas).landmarks.map((l) => intoWhole(pack(l), piece));
  };
}

export interface People { picture: Blob; people: Box[] }
/** Everyone in one picture. With `tap`: only the person at that place, looked for more closely. */
export async function findPeople(blob: Blob, t: number, signal: AbortSignal, tap?: { x: number; y: number }): Promise<People> {
  const { video, close } = await openVideo(blob);
  const gl = surface();
  let model: PoseLandmarker | undefined;
  try {
    try { model = await start(gl.canvas, 4); } catch (e) { console.error(e); throw new LoadError(String(e)); }
    await seek(video, t);
    const ratio = video.videoWidth / video.videoHeight;
    const find = finder(video, model);
    const square = (x: number, y: number, side: number): Box => ({ x: x - side / ratio / 2, y: y - side / 2, w: side / ratio, h: side });
    const short = Math.min(1, ratio);
    const pieces: Box[] = [];
    if (tap) for (const s of [1, 0.6, 0.4, 0.25]) pieces.push(square(tap.x, tap.y, s * short));
    else {
      pieces.push(square(0.5, 0.5, Math.max(1, ratio)));
      // Closer looks, half over each other: small people are not found in the whole picture.
      for (const s of [1, 0.55]) {
        const side = s * short;
        const places = (length: number) => { const n = Math.max(1, Math.ceil((length / side - 1) * 2) + 1); return Array.from({ length: n }, (_, i) => (n === 1 ? 0.5 : (side / 2 + ((length - side) * i) / (n - 1)) / length)); };
        for (const x of places(ratio)) for (const y of places(1)) pieces.push(square(x, y, side));
      }
    }
    const found: number[][] = [];
    for (const p of pieces) {
      signal.throwIfAborted();
      found.push(...find(p));
      await new Promise((r) => { setTimeout(r); });
    }
    let bodies = everyone(found, ratio);
    if (tap) {
      const near = (b: Box) => Math.hypot((b.x + b.w / 2 - tap.x) * ratio, b.y + b.h / 2 - tap.y);
      const on = (b: Box) => tap.x > b.x - 0.02 && tap.x < b.x + b.w + 0.02 && tap.y > b.y - 0.03 && tap.y < b.y + b.h + 0.03;
      bodies = bodies.filter((p) => on(boxOf(p)!)).sort((a, b) => near(boxOf(a)!) - near(boxOf(b)!) || sureness(b) - sureness(a)).slice(0, 1);
    }
    const f = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(video.videoWidth * f); c.height = Math.round(video.videoHeight * f);
    c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height);
    const picture = await new Promise<Blob>((done, fail) => { c.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/jpeg', 0.85); });
    return { picture, people: bodies.slice(0, 8).map((p) => boxOf(p)!) };
  } finally { model?.close(); gl.free(); close(); }
}

export interface FollowOptions extends Omit<TrackOptions, 'slow' | 'locate'> {
  /** Around the person at the mark. */
  person: Box;
  /** Missing = not known: a longer piece is followed. */
  slow?: number;
}
/** Follows one person from the mark to both sides, also when the camera moves and others are there. Stops where the view changes. */
export async function followPerson(blob: Blob, o: FollowOptions): Promise<{ track: Track; poster?: Blob; moving: boolean; cut: boolean }> {
  const { video, close } = await openVideo(blob);
  const gl = surface();
  let model: PoseLandmarker | undefined;
  try {
    try { model = await start(gl.canvas, 3); } catch (e) { console.error(e); throw new LoadError(String(e)); }
    o.signal.throwIfAborted();
    o.onStart();
    const fps = await measureFps(video, o.mark - 0.3);
    const slow = o.slow ?? Math.min(4, LONGEST / (o.before + o.after));
    const from = Math.max(0, o.mark - o.before * slow);
    const to = Math.min(video.duration, o.mark + o.after * slow);
    const step = stepOf(fps, slow, to - from);
    const [w, h] = [video.videoWidth, video.videoHeight];
    const ratio = w / h;
    const find = finder(video, model);
    const f = Math.min(1, LONG_SIDE / Math.max(w, h));
    const show = document.createElement('canvas');
    show.width = Math.round(w * f); show.height = Math.round(h * f);
    const g = show.getContext('2d')!;
    const small = document.createElement('canvas');
    small.width = Math.round((GREY_SIDE * w) / Math.max(w, h)); small.height = Math.round((GREY_SIDE * h) / Math.max(w, h));
    const s = small.getContext('2d', { willReadFrequently: true })!;
    const grey = (): Grey => { s.drawImage(video, 0, 0, small.width, small.height); return toGrey(s.getImageData(0, 0, small.width, small.height).data, small.width, small.height); };

    const frames = new Map<number, Frame>();
    let still: Blob | undefined;
    let cut = false;
    let done = 0;
    const watches: CameraWatch[] = [];
    let first: { box: Box; grey: Grey } | undefined;
    // In the middle of a picture: right on the edge between two, rounding skips some and shows others twice.
    const middle = (Math.floor(o.mark / step) + 0.5) * step;
    for (const way of [1, -1] as const) {
      let box = first?.box ?? o.person;
      let speed = { x: 0, y: 0 };
      let lost = 0;
      let watch: CameraWatch | undefined;
      if (first) watches.push(watch = new CameraWatch(first.grey));
      for (let t = way === 1 ? middle : middle - step; t >= from && t < to; t += step * way) {
        o.signal.throwIfAborted();
        const real = Math.round((await seek(video, t)) * 1e4) / 1e4;
        done += step;
        if (frames.has(real)) continue;
        const now = grey();
        if (watch && !watch.next(now, box)) { cut = true; break; }
        if (!still) still = await poster(video);
        const guess: Box = { ...box, x: box.x + speed.x, y: box.y + speed.y };
        const p = samePerson(find(pieceAround(guess, ratio, 1.8 + Math.min(lost, 8) * 0.15)), guess, ratio, 0.45 + Math.min(lost, 8) * 0.05);
        const b = p && boxOf(p);
        if (b) {
          const d = { x: b.x + b.w / 2 - box.x - box.w / 2, y: b.y + b.h / 2 - box.y - box.h / 2 };
          speed = lost ? { x: 0, y: 0 } : { x: speed.x * 0.5 + d.x * 0.5, y: speed.y * 0.5 + d.y * 0.5 };
          // The box of one picture jumps with every arm; its size changes slowly.
          const soft = (a: number, c: number) => a * 0.6 + c * 0.4;
          const size = { w: soft(box.w, b.w), h: soft(box.h, b.h) };
          box = { x: b.x + b.w / 2 - size.w / 2, y: b.y + b.h / 2 - size.h / 2, ...size };
          lost = 0;
        } else { lost++; speed = { x: 0, y: 0 }; }
        if (!watch) { first = { box, grey: now }; watches.push(watch = new CameraWatch(now)); }
        frames.set(real, { t: real, p: p ?? null });
        g.drawImage(video, 0, 0, show.width, show.height);
        o.onFrame(show, p ?? null, Math.min(1, done / (to - from)));
        await new Promise((r) => { setTimeout(r); });
      }
    }
    const list = [...frames.values()].sort((a, b) => a.t - b.t);
    return { track: { width: w, height: h, fps: Math.round(1 / step), frames: list }, poster: still, moving: watches.some((x) => x.moving), cut };
  } finally { model?.close(); gl.free(); close(); }
}
