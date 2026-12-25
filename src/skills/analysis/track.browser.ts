// Finds the body in a clip, picture by picture, on this device. Uses Google's MediaPipe (Apache-2.0); program and
// model are published with the app, so no video and no request goes anywhere else.
// Stay on 0.10.x: from 1.x on, MediaPipe reports usage to Google (a test checks this).
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { pack, type Frame, type Track } from './track';
import { measureFps, openVideo, poster, seek } from './video';
import { modelPath, program, surface } from './vision.browser';

/** Larger pictures cost time and don't make the points better. */
const LONG_SIDE = 720;
/** More pictures per second than this only for real slow motion around the hit. */
const FPS = 60;
const MOST = 260;
/** For the first look at the whole clip: real pictures per second, and the most seconds before and after the mark. */
const [LOOK, FAR] = [20, 8];

async function start(canvas: HTMLCanvasElement): Promise<PoseLandmarker> {
  const { PoseLandmarker: P } = await import('@mediapipe/tasks-vision');
  // The processor and not the graphics chip: slower, but the same result on every phone.
  return P.createFromOptions(program, {
    canvas,
    baseOptions: { modelAssetPath: modelPath('pose_landmarker_full.task'), delegate: 'CPU' },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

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
    // Slow motion has more real pictures per second than needed far from the hit.
    const track = await follow(from, to, Math.max(finest, (to - from) / MOST), [o.locate ? 0.35 : 0, 1], mark);
    return { track, mark, poster: still };
  } finally {
    model?.close();
    gl.free();
    close();
  }
}
