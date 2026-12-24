import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTvPlayer, streamUrl, useTv } from '../src/core/tv/airplay';

const CARD = 'https://app.test/tv/card.mp4';
const A = 'https://app.test/a.mp4';
const B = 'https://app.test/b.mp4';

/** Stands in for Safari's <video>: records what it is told and lets a test connect or drop a TV. */
class FakeVideo extends EventTarget {
  src = ''; playing = false; currentTime = 0; pickers = 0;
  webkitCurrentPlaybackTargetIsWireless = false;
  play() { this.playing = true; return Promise.resolve(); }
  pause() { this.playing = false; }
  load() { if (!this.src) this.target(false); }
  removeAttribute() { this.src = ''; }
  webkitShowPlaybackTargetPicker() { this.pickers++; }
  target(on: boolean) { this.webkitCurrentPlaybackTargetIsWireless = on; this.dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged')); }
}
const setup = () => {
  const v = new FakeVideo();
  const audio: boolean[] = [];
  return { v, audio, tv: createTvPlayer(() => v as unknown as HTMLVideoElement, () => CARD, (on) => audio.push(on)) };
};

beforeEach(() => { vi.useFakeTimers(); useTv.setState({ found: 'unknown', status: 'off', tried: false, canStream: false, bigScreen: false }); });
afterEach(() => { vi.useRealTimers(); });

describe('AirPlay', () => {
  it('sends only shipped videos, with a full address the TV can fetch itself', () => {
    expect(streamUrl('/app/media/x.mp4', 'https://me.test/app/notes/1')).toBe('https://me.test/app/media/x.mp4?tv');
    expect(streamUrl(undefined, 'https://me.test/')).toBeNull();
    // A recording lives on this device only, and other addresses are not ours to send.
    expect(streamUrl('blob:https://me.test/0f3a', 'https://me.test/')).toBeNull();
    expect(streamUrl('https://other.test/x.mp4', 'https://me.test/')).toBeNull();
  });

  it('opening the list is not a connection, and the video already plays, or iPhone sends only sound', () => {
    const { v, tv, audio } = setup();
    expect(tv.pick()).toBe(false);
    tv.show({ url: A, playing: true });
    expect(tv.pick()).toBe(true);
    expect([v.pickers, v.src, v.playing, useTv.getState().status]).toEqual([1, A, true, 'off']);
    expect(audio).toEqual([true]);
    // Pausing or closing the list must not end it while a TV is being chosen.
    tv.show({ url: B, playing: false }).remove();
    expect(v.playing).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect([audio, v.playing, useTv.getState().tried]).toEqual([[true, false], false, true]);
  });

  it('follows pause, resume and the next video on one connection; no video shows the card', () => {
    const { v, tv } = setup();
    const feed = tv.show({ url: A, playing: true });
    tv.pick(); v.target(true);
    expect([useTv.getState().status, v.playing]).toEqual(['on', true]);
    feed.update({ url: A, playing: false });
    expect(v.playing).toBe(false);
    feed.update({ url: B, playing: true });
    expect([v.src, v.playing]).toEqual([B, true]);
    feed.update({ url: null, playing: true });
    expect([v.src, useTv.getState().canStream, useTv.getState().status]).toEqual([CARD, false, 'on']);
    feed.update({ url: A, playing: true });
    expect(v.src).toBe(A);
    v.playing = false; v.currentTime = 5; v.dispatchEvent(new Event('ended'));
    expect([v.currentTime, v.playing]).toEqual([0, true]);
  });

  it('tells a lost TV from one you disconnected, and can connect again', () => {
    const { v, tv, audio } = setup();
    tv.show({ url: A, playing: true });
    tv.pick(); v.target(true);
    vi.advanceTimersByTime(120_000);
    v.target(false);
    expect([useTv.getState().status, v.playing]).toEqual(['lost', false]);
    tv.pick(); v.target(true);
    expect([useTv.getState().status, v.playing, v.src]).toEqual(['on', true, A]);
    tv.pick(); v.target(false);
    expect(useTv.getState().status).toBe('off');
    expect(audio.at(-1)).toBe(false);
  });

  it('a file the TV or phone cannot load becomes the card, once', () => {
    const { v, tv } = setup();
    tv.show({ url: A, playing: true });
    tv.pick(); v.target(true);
    v.dispatchEvent(new Event('error'));
    expect(v.src).toBe(CARD);
    v.dispatchEvent(new Event('error'));
    expect(v.src).toBe(CARD);
  });

  it('a window over the page takes the TV and gives it back; leaving ends the stream after a minute', () => {
    const { v, tv } = setup();
    const page = tv.show({ url: A, playing: false });
    tv.pick(); v.target(true);
    const info = tv.show({ url: B, playing: true });
    expect(v.src).toBe(B);
    info.remove();
    expect([v.src, v.playing]).toEqual([A, false]);
    page.remove();
    vi.advanceTimersByTime(30_000);
    expect(useTv.getState().status).toBe('on');
    vi.advanceTimersByTime(31_000);
    expect([useTv.getState().status, v.src]).toEqual(['off', '']);
  });

  it('looks for TVs only while a button is on screen', () => {
    const { v, tv } = setup();
    const say = (availability: string) => v.dispatchEvent(Object.assign(new Event('webkitplaybacktargetavailabilitychanged'), { availability }));
    const one = tv.watch(); const two = tv.watch();
    say('available'); expect(useTv.getState().found).toBe('yes');
    one(); say('not-available'); expect(useTv.getState().found).toBe('no');
    two(); say('available'); expect(useTv.getState().found).toBe('no');
  });
});
