import { describe, expect, it } from 'vitest';
import { renderWav } from '../src/core/cues/audio';

describe('renderWav', () => {
  it('writes a valid mono 16-bit WAV with sound in it', async () => {
    const b = renderWav([{ f: 660, d: 0.2, v: 0.5, w: 'square' }, { f: 990, d: 0.3, v: 0.5, at: 0.15 }]);
    const v = new DataView(await b.arrayBuffer());
    const str = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
    expect(str(0)).toBe('RIFF');
    expect(str(8)).toBe('WAVE');
    expect(v.getUint32(24, true)).toBe(22050);
    const n = v.getUint32(40, true) / 2;
    expect(n).toBeGreaterThan(22050 * 0.45);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(v.getInt16(44 + i * 2, true)));
    expect(peak).toBeGreaterThan(8000);
  });
});
