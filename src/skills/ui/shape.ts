// Where the points and names of the score chart go, for any number of parts from three up.
export const SHAPE = { width: 330, radius: 80 };
/** With fewer parts there is no shape to draw. */
export const drawable = (parts: number): boolean => parts >= 3;

export interface Corner { x: number; y: number }
/** The first part is at the top, the others follow clockwise. `share`: 0 = middle, 1 = outer line. */
export function corner(i: number, count: number, share = 1): Corner {
  const a = (i / count) * 2 * Math.PI - Math.PI / 2;
  return { x: Math.cos(a) * SHAPE.radius * share, y: Math.sin(a) * SHAPE.radius * share };
}

/** A name in at most two short lines. Whole names are in the list below the chart. */
export function lines(name: string, most = 11): string[] {
  const out: string[] = [];
  for (const word of name.trim().split(/\s+|(?<=-)/)) {
    const last = out.at(-1);
    const joined = last === undefined ? word : last.endsWith('-') ? last + word : `${last} ${word}`;
    if (last !== undefined && joined.length <= most) out[out.length - 1] = joined; else out.push(word);
  }
  const short = out.length > 2 ? [out[0], `${out[1]}…`] : out;
  return short.map((l) => (l.length > most + 1 ? `${l.slice(0, most - 1)}…` : l));
}
