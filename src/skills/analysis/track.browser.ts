// Finds the body in a clip, picture by picture, on this device. Uses Google's MediaPipe (Apache-2.0); program and
// model are published with the app, so no video and no request goes anywhere else.
// Stay on 0.10.x: from 1.x on, MediaPipe reports usage to Google (a test checks this).
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { pack, type Frame, type Track } from './track';
import { measureFps, openVideo, poster, seek } from './video';

/** Larger pictures cost time and don't make the points better. */
const LONG_SIDE = 720;
/** More pictures per second than this only for real slow motion around the hit. */
const FPS = 60;
const MOST = 260;

async function start(): Promise<PoseLandmarker> {
  const { PoseLandmarker: P } = await import('@mediapipe/tasks-vision');
  // The processor and not the graphics chip: slower, but the same result on every phone.
  return P.createFromOptions({ wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl }, {
    baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}vision/pose_landmarker_full.task`, delegate: 'CPU' },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
}

export interface TrackOptions {
  /** Seconds of the video. */
  mark: number;
  /** Real seconds before and after the mark. */
  before: number; after: number; slow: number;
  signal: AbortSignal;
  onStart: () => void;
  onFrame: (picture: HTMLCanvasElement, points: number[] | null, done: number) => void;
}
/** `loading`: the program or the model could not be fetched. */
export class LoadError extends Error {}

export async function trackClip(blob: Blob, o: TrackOptions): Promise<{ track: Track; poster?: Blob }> {
  const { video, close } = await openVideo(blob);
  let model: PoseLandmarker | undefined;
  try {
    try { model = await start(); } catch (e) { console.error(e); throw new LoadError('body tracking'); }
    o.signal.throwIfAborted();
    o.onStart();
    const fps = await measureFps(video, o.mark - 0.3);
    const f = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * f); canvas.height = Math.round(video.videoHeight * f);
    const g = canvas.getContext('2d', { willReadFrequently: true })!;

    const from = Math.max(0, o.mark - o.before * o.slow);
    const to = Math.min(video.duration, o.mark + o.after * o.slow);
    // Slow motion has more real pictures per second than needed far from the hit.
    const step = Math.max(1 / Math.min(fps, FPS * Math.max(1, o.slow / 2)), (to - from) / MOST);
    const frames: Frame[] = [];
    let still: Blob | undefined;
    let last = -1;
    for (let t = from + step / 2; t < to; t += step) {
      o.signal.throwIfAborted();
      const real = await seek(video, t);
      if (real <= last + 1e-4) continue;
      last = real;
      g.drawImage(video, 0, 0, canvas.width, canvas.height);
      // Time for the model runs evenly, whatever the video says.
      const found = model.detectForVideo(canvas, Math.round(real * 1000) + 1).landmarks[0];
      const p = found ? pack(found) : null;
      frames.push({ t: Math.round(real * 1e4) / 1e4, p });
      if (!still && real >= o.mark) still = await poster(video);
      o.onFrame(canvas, p, (t - from) / (to - from));
      // Lets the page draw and react.
      await new Promise((r) => { setTimeout(r); });
    }
    return { track: { width: video.videoWidth, height: video.videoHeight, fps: Math.round(1 / step), frames }, poster: still };
  } finally {
    model?.close();
    close();
  }
}
