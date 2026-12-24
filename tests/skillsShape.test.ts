import { describe, expect, it } from 'vitest';
import { corner, drawable, lines, SHAPE } from '../src/skills/ui/shape';

describe('score chart', () => {
  it('needs three parts', () => { expect([2, 3, 6].map(drawable)).toEqual([false, true, true]); });
  it.each([3, 4, 5, 6])('spreads %i parts evenly, the first at the top', (n) => {
    expect(corner(0, n).x).toBeCloseTo(0);
    expect(corner(0, n).y).toBeCloseTo(-SHAPE.radius);
    const sides = Array.from({ length: n }, (_, i) => { const [a, b] = [corner(i, n), corner(i + 1, n)]; return Math.hypot(a.x - b.x, a.y - b.y); });
    for (const s of sides) expect(s).toBeCloseTo(sides[0]);
    expect(Math.hypot(corner(1, n, 0.5).x, corner(1, n, 0.5).y)).toBeCloseTo(SHAPE.radius / 2);
  });
  it('breaks names into two short lines', () => {
    expect(lines('Toss')).toEqual(['Toss']);
    expect(lines('Follow-through')).toEqual(['Follow-', 'through']);
    expect(lines('Plant foot')).toEqual(['Plant foot']);
    expect(lines('Short finish')).toEqual(['Short', 'finish']);
    for (const l of lines('A very long name for one single part of it')) expect(l.length).toBeLessThanOrEqual(12);
    expect(lines('Schmetterschlagbewegung')).toEqual(['Schmetters…']);
  });
});
