// Reading single pictures out of a video, in the browser.

type FrameInfo = { mediaTime: number };
type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (run: (now: number, info: FrameInfo) => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

const once = (el: HTMLElement, name: string, ms: number) => new Promise<void>((done, fail) => {
  const timer = setTimeout(() => { off(); fail(new Error(`no ${name}`)); }, ms);
  const ok = () => { off(); done(); };
  const bad = () => { off(); fail(new Error('video error')); };
  const off = () => { clearTimeout(timer); el.removeEventListener(name, ok); el.removeEventListener('error', bad); };
  el.addEventListener(name, ok); el.addEventListener('error', bad);
});

/** Some recorders leave the length out of the file; going far beyond the end makes the browser work it out. */
export async function readyVideo(video: HTMLVideoElement): Promise<void> {
  if (video.readyState < 1) await once(video, 'loadedmetadata', 20_000);
  if (!Number.isFinite(video.duration)) {
    video.currentTime = 1e7;
    await once(video, 'durationchange', 5000).catch(() => undefined);
    video.currentTime = 0;
    await once(video, 'seeked', 5000).catch(() => undefined);
  }
  if (!video.videoWidth) throw new Error('no picture');
}

/** Opens a video outside the page's layout. Call `close` when done. */
export async function openVideo(blob: Blob): Promise<{ video: HTMLVideoElement; close: () => void }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  // In the page but invisible: Safari doesn't decode pictures of a video that isn't.
  video.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
  video.setAttribute('aria-hidden', 'true');
  document.body.append(video);
  const close = () => { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); URL.revokeObjectURL(url); };
  try {
    video.src = url;
    video.load();
    await readyVideo(video);
    if (!hasPicture(video)) await wake(video);
    return { video, close };
  } catch (e) { close(); throw e; }
}

/** Shows the picture at a time and says which time it really has. */
export async function seek(video: HTMLVideoElement, t: number): Promise<number> {
  const v = video as FrameVideo;
  const to = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.001));
  if (Math.abs(v.currentTime - to) < 1e-4 && v.readyState >= 2) return to;
  // Safari reports "seeked" before the new picture can be drawn; the frame callback comes with the picture.
  let id: number | undefined;
  const shown = v.requestVideoFrameCallback ? new Promise<number>((done) => { id = v.requestVideoFrameCallback!((_n, info) => done(info.mediaTime)); }) : undefined;
  const arrived = once(v, 'seeked', 4000);
  v.currentTime = to;
  await arrived;
  const real = await Promise.race([shown ?? Promise.resolve(to), new Promise<undefined>((r) => { setTimeout(r, 150); })]);
  if (real === undefined && id !== undefined) v.cancelVideoFrameCallback?.(id);
  return real ?? to;
}

/** Whether the browser really gives out a picture: a video can be ready and still be empty. */
export function hasPicture(video: HTMLVideoElement): boolean {
  if (video.readyState < 2) return false;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(video, 0, 0, 1, 1);
  return g.getImageData(0, 0, 1, 1).data[3] > 0;
}

/**
 * Safari on the iPhone shows nothing of a video until it has played (WebKit bug 197608), so it plays without sound for
 * a moment. False when that isn't allowed, for example while saving battery; then it has to come from a tap.
 */
export async function wake(video: HTMLVideoElement): Promise<boolean> {
  video.muted = true;
  const v = video as FrameVideo;
  const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });
  try {
    const shown = new Promise<void>((done) => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => done()); else void wait(120).then(done); });
    await Promise.race([v.play(), wait(3000).then(() => { throw new Error('no start'); })]);
    await Promise.race([shown, wait(600)]);
    return true;
  } catch { return false; } finally { v.pause(); }
}

/** Pictures per second, measured by playing a short piece slowly. 30 when the browser can't tell. */
export async function measureFps(video: HTMLVideoElement, near: number): Promise<number> {
  const v = video as FrameVideo;
  if (!v.requestVideoFrameCallback) return 30;
  await seek(v, Math.max(0, Math.min(near, v.duration - 0.6)));
  const times: number[] = [];
  let on = true;
  const next = (_n: number, info: FrameInfo) => { times.push(info.mediaTime); if (on) v.requestVideoFrameCallback!(next); };
  v.requestVideoFrameCallback(next);
  v.playbackRate = 0.25;
  try { await v.play(); await new Promise((r) => { setTimeout(r, 1100); }); } catch { /* not allowed to play: the usual rate */ }
  on = false;
  v.pause();
  v.playbackRate = 1;
  return fpsFrom(times);
}

export function fpsFrom(times: number[]): number {
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 0.001).sort((a, b) => a - b);
  if (gaps.length < 4) return 30;
  // Skipped pictures make long gaps, never short ones, so the shorter ones are right.
  const gap = gaps[Math.floor(gaps.length * 0.3)];
  const fps = 1 / gap;
  const usual = [24, 25, 30, 48, 50, 60, 100, 120, 200, 240].find((u) => Math.abs(u - fps) / u < 0.06);
  return usual ?? Math.round(fps);
}

/** A small still for lists. */
export async function poster(video: HTMLVideoElement): Promise<Blob | undefined> {
  const c = document.createElement('canvas');
  const f = 320 / Math.max(video.videoWidth, video.videoHeight);
  c.width = Math.round(video.videoWidth * f); c.height = Math.round(video.videoHeight * f);
  c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height);
  return new Promise((done) => { c.toBlob((b) => done(b ?? undefined), 'image/jpeg', 0.75); });
}
