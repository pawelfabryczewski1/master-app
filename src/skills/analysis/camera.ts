// Did the camera stand still, and does the picture jump to another view? Works on tiny grey pictures.
// No browser code: tested in Node.

export interface Grey { w: number; h: number; px: Uint8Array | Uint8ClampedArray }
/** Parts of the picture's width and height. */
export interface Box { x: number; y: number; w: number; h: number }

/** Long side of the grey pictures. */
export const GREY_SIDE = 96;
/** Farthest movement that is looked for, in grey pixels. */
const REACH = 7;
/** Differences above this count the same, so a person walking through doesn't look like a moving camera. */
const CAP = 40;
/** From here on the camera moved: a bit more than one percent of the picture. */
const MOVED = 1.2;
/** Mean difference between two pictures in a row that belongs to another view. */
const CUT = 17;

export function toGrey(rgba: Uint8ClampedArray, w: number, h: number): Grey {
  const px = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i++) px[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  return { w, h, px };
}

export interface Shift { dx: number; dy: number; cost: number; /** The background has enough in it to tell. */ sure: boolean }

/** How far the background moved from a to b, between two columns, leaving out the body. */
export function shiftOf(a: Grey, b: Grey, body?: Box, from = 0, to = a.w): Shift {
  const inside = (x: number, y: number) => !!body && x >= (body.x - 0.04) * a.w && x <= (body.x + body.w + 0.04) * a.w && y >= (body.y - 0.04) * a.h && y <= (body.y + body.h + 0.04) * a.h;
  const spots: number[] = [];
  for (let y = REACH; y < a.h - REACH; y++) for (let x = Math.max(from, REACH); x < Math.min(to, a.w - REACH); x++) if (!inside(x, y)) spots.push(y * a.w + x);
  if (spots.length < 60) return { dx: 0, dy: 0, cost: 0, sure: false };
  const cost = (dx: number, dy: number) => {
    let sum = 0;
    const d = dy * a.w + dx;
    for (const i of spots) sum += Math.min(CAP, Math.abs(a.px[i] - b.px[i + d]));
    return sum / spots.length;
  };
  let best = { dx: 0, dy: 0, cost: cost(0, 0) };
  for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) {
    const c = cost(dx, dy);
    if (c < best.cost) best = { dx, dy, cost: c };
  }
  const { dx, dy } = best;
  const edge = Math.abs(dx) === REACH || Math.abs(dy) === REACH;
  // Between two pixels: the lowest point of a curve through the three costs.
  const fine = (l: number, r: number) => { const k = l + r - 2 * best.cost; return k > 1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * k))) : 0; };
  const beside = edge ? undefined : { l: cost(dx - 1, dy), r: cost(dx + 1, dy), u: cost(dx, dy - 1), d: cost(dx, dy + 1) };
  const far = edge ? best.cost : Math.min(...[[-3, 0], [3, 0]].map(([x]) => (Math.abs(dx + x) <= REACH ? cost(dx + x, dy) : Infinity)));
  return { dx: dx + (beside ? fine(beside.l, beside.r) : 0), dy: dy + (beside ? fine(beside.u, beside.d) : 0), cost: best.cost, sure: edge || far > best.cost * 1.25 + 0.8 };
}

/** Looks at the pictures one after the other, starting from the marked one. */
export class CameraWatch {
  private last: Grey;
  private seen = 0;
  private unsure = 0;
  private moves = 0;
  private readonly first: Grey;
  constructor(first: Grey) { this.first = first; this.last = first; }

  /** False: another view begins here. */
  next(g: Grey, body?: Box): boolean {
    if (shiftOf(this.last, g, body).cost > CUT) return false;
    this.last = g;
    // Both halves on their own: zooming moves them apart.
    const halves = [shiftOf(this.first, g, body, 0, g.w / 2), shiftOf(this.first, g, body, g.w / 2)];
    this.seen++;
    const clear = halves.filter((s) => s.sure);
    if (!clear.length) this.unsure++;
    else if (clear.some((s) => Math.hypot(s.dx, s.dy) > MOVED)) this.moves++;
    return true;
  }
  /** Moving when it moved in some pictures, and also when the background says nothing. */
  get moving(): boolean { return this.seen > 0 && (this.moves > Math.max(1, this.seen * 0.04) || this.unsure > this.seen / 2); }
}
