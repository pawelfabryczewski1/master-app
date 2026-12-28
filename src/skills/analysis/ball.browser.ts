// Looks for the ball around the hit, on this device. Model: EfficientDet-Lite2 from Google's MediaPipe (Apache-2.0).
import type { ObjectDetector } from '@mediapipe/tasks-vision';
import type { Technique } from '../types';
import { findFlight, type Seen } from './ball';
import { Motion } from './motion';
import type { BallMarks } from './score';
import type { Track } from './track';
import { openVideo, seek } from './video';
import { modelPath, program, surface } from './vision.browser';

/** Side of the piece of the picture that the model looks at, in pixels. */
const PIECE = 448;
/** Real seconds around the mark, and the most pictures looked at. */
const [BEFORE, AFTER, MOST] = [0.2, 0.42, 40];
/** Milliseconds. On a slow phone the search ends here and works with what it has seen. */
const LONGEST = 30_000;

async function start(canvas: HTMLCanvasElement): Promise<ObjectDetector> {
  const { ObjectDetector: D } = await import('@mediapipe/tasks-vision');
  return D.createFromOptions(program, {
    canvas,
    baseOptions: { modelAssetPath: modelPath('ball_detector.tflite'), delegate: 'CPU' },
    runningMode: 'IMAGE', scoreThreshold: 0.12, categoryAllowlist: ['sports ball'], maxResults: 4,
  });
}

/** Undefined when the ball isn't seen clearly enough: then the person can mark it. */
export async function findBall(blob: Blob, tech: Technique, track: Track, o: { mark: number; slow: number; side: 'left' | 'right'; heightCm: number; signal: AbortSignal; onStep: (share: number) => void }): Promise<BallMarks | undefined> {
  if (!tech.ball?.find || !tech.motion) return undefined;
  const m = new Motion(track, { ...o, forward: tech.motion.forward });
  const hand = (t: number) => m.pixel(`main.${tech.motion!.hitJoint}`, t / o.slow);
  const { video, close } = await openVideo(blob);
  const gl = surface();
  let model: ObjectDetector | undefined;
  try {
    model = await start(gl.canvas);
    const [w, h] = [video.videoWidth, video.videoHeight];
    const side = Math.min(Math.max(w, h), m.metre * m.height * 1.9);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PIECE;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const [from, to] = [Math.max(0, o.mark - BEFORE * o.slow), Math.min(video.duration, o.mark + AFTER * o.slow)];
    const step = Math.max(1 / track.fps, (to - from) / MOST);
    const seen: Seen[] = [];
    let last = -1;
    const end = Date.now() + LONGEST;
    for (let t = from + step / 2; t < to && Date.now() < end; t += step) {
      o.signal.throwIfAborted();
      const real = await seek(video, t);
      if (real <= last + 1e-4) continue;
      last = real;
      const at = hand(real);
      if (!at) continue;
      // More room in front, where the ball goes.
      const [x, y] = [at.x + m.direction * side * 0.28 - side / 2, at.y - side * 0.08 - side / 2];
      // Only the part inside the picture: Safari draws nothing when the source reaches over the edge.
      const [x0, y0, x1, y1] = [Math.max(0, x), Math.max(0, y), Math.min(w, x + side), Math.min(h, y + side)];
      if (x1 <= x0 || y1 <= y0) continue;
      const f = PIECE / side;
      g.fillStyle = '#000'; g.fillRect(0, 0, PIECE, PIECE);
      g.drawImage(video, x0, y0, x1 - x0, y1 - y0, (x0 - x) * f, (y0 - y) * f, (x1 - x0) * f, (y1 - y0) * f);
      for (const d of model.detect(canvas).detections) {
        const b = d.boundingBox;
        if (b) seen.push({ t: real, x: x + (b.originX + b.width / 2) / f, y: y + (b.originY + b.height / 2) / f, size: Math.max(b.width, b.height) / f, score: d.categories[0].score });
      }
      o.onStep((t - from) / (to - from));
      await new Promise((r) => { setTimeout(r); });
    }
    const found = findFlight(seen, { metre: m.metre, direction: m.direction, diameterCm: tech.ball.diameterCm, hand, head: (t) => m.pixel('nose', t / o.slow), hips: (t) => m.pixel('main.hip', t / o.slow), mark: o.mark, slow: o.slow, width: w, height: h });
    return found && { ...found, auto: true };
  } finally { model?.close(); gl.free(); close(); }
}
