/**
 * Where a point, a box, an oval or some text is, frame by frame on a clip. An outline has its own way of moving, point
 * by point (track.js). These keep their kind: an oval's still an oval, only somewhere else, another size, or turned.
 */
import type { PictureShape } from '../format/schema.ts';
import type { Pt } from './surface.ts';
import { controls, track, type Level, type Loop } from './track.js';

export type Placed = Extract<PictureShape, { shape: 'point' | 'box' | 'ellipse' | 'text' }>;
export type Where = NonNullable<Placed['keys']>[string];
export type Keyed = Placed & { keys: Record<string, Where>; moves: 'whole' | 'still' };

/** What says where each is. The words, and how big they are, are the same throughout. */
const FIELDS = { point: ['at'], text: ['at', 'turn'], ellipse: ['at', 'r', 'turn'], box: ['from', 'to', 'turn'] } as const;
export const isPlaced = (s: { shape: string }): s is Placed => s.shape in FIELDS;
export const isKeyed = (s: { shape: string }): s is Keyed => isPlaced(s) && !!s.keys;
export const whereOf = (s: Placed): Where => { const from = s as unknown as Record<string, unknown>; return Object.fromEntries(FIELDS[s.shape].flatMap((k) => (from[k] === undefined ? [] : [[k, from[k]]]))) as unknown as Where; };
export const placedAt = <S extends Placed>(s: S, w: Where): S => { const { turn: _, ...rest } = s as S & { turn?: number }; return { ...rest, ...w } as unknown as S; };
/** Where it is itself is where it's first put, so anything that knows nothing of clips has that to go on. */
export const based = <S extends Placed>(s: S): S => (s.keys ? placedAt(s, s.keys[Object.keys(s.keys).map(Number).sort((a, b) => a - b)[0]!]!) : s);
/** The same as it is now, and still. */
export const stopped = <S extends Placed>(s: S): S => { const { keys: _, moves: _m, ...rest } = s; return rest as S; };

/** Whether it's there on a frame of a clip at all. */
export const isOn = (s: { shape: string }, f: number) => { const on = 'frames' in s && (s.frames as [number, number] | undefined); return !on || (f >= on[0] && f <= on[1]); };

const DEG = Math.PI / 180, r5 = (v: number) => Math.round(v * 1e5) / 1e5, turned = (cos: number, sin: number) => { const t = Math.round((((Math.atan2(sin, cos) / DEG) % 360) + 360) * 10) / 10 % 360; return t ? { turn: t } : {}; };
/** Its middle, half its width and height in pixels, and its turn. A spot has a little round it to go by, and so do words. */
const frameOf = (s: Placed, W: number, H: number): { c: Pt; r: Pt; turn: number } => {
  if (s.shape === 'ellipse') return { c: [s.at[0] * W, s.at[1] * H], r: [s.r[0] * W, s.r[1] * H], turn: s.turn ?? 0 };
  if (s.shape === 'box') return { c: [((s.from[0] + s.to[0]) / 2) * W, ((s.from[1] + s.to[1]) / 2) * H], r: [((s.to[0] - s.from[0]) / 2) * W, ((s.to[1] - s.from[1]) / 2) * H], turn: s.turn ?? 0 };
  const r = Math.max(0.02 * Math.max(W, H), s.shape === 'text' ? s.size * H * 0.6 : 0); return { c: [s.at[0] * W, s.at[1] * H], r: [r, r], turn: 0 };
};
const N = 12, ROUND = Array.from({ length: N }, (_, i): Pt => [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)]);

/** Where it is on every frame. look: the clip, frame by frame (track.js's pyramids), or if it follows nothing, as many blanks. */
export function placesOf(look: Level[][], s: Keyed, loop: Loop | null | undefined, W: number, H: number): Where[] {
  // Steadily from each place to the next. A turn goes as the way it faces, so it never goes the long way round.
  const facing = (w: Where): Pt => { const t = (('turn' in w && w.turn) || 0) * DEG; return [Math.cos(t), Math.sin(t)]; }, spots = (w: Where): Pt[] => ('from' in w ? [w.from, w.to] : 'r' in w ? [w.at, w.r] : [w.at]);
  const blank = look.map(() => [{ w: 1, h: 1, g: new Float32Array(0) }]), eased = track(blank, { closed: false, moves: 'still', keys: Object.fromEntries(Object.entries(s.keys).map(([f, w]) => [f, [...spots(w), facing(w)]])) }, loop).map((p) => {
    const c = controls(p, false) as Pt[], [cos, sin] = c.at(-1)!, q = c.slice(0, -1).map(([x, y]): Pt => [r5(x), r5(y)]), by = s.shape === 'point' ? {} : turned(cos, sin);
    return (s.shape === 'box' ? { from: q[0]!, to: q[1]!, ...by } : s.shape === 'ellipse' ? { at: q[0]!, r: q[1]!, ...by } : { at: q[0]!, ...by }) as Where;
  });
  if (s.moves === 'still') return eased;
  // In one piece: a ring round it is followed, and it's put back where that ends up.
  const ring = (w: Where): Pt[] => { const { c, r, turn } = frameOf(placedAt(s, w), W, H), [a, b] = [Math.cos(turn * DEG), Math.sin(turn * DEG)]; return ROUND.map(([x, y]) => [(c[0] + x * r[0] * a - y * r[1] * b) / W, (c[1] + x * r[0] * b + y * r[1] * a) / H]); };
  return track(look, { closed: true, moves: 'whole', keys: Object.fromEntries(Object.entries(s.keys).map(([f, w]) => [f, ring(w)])) }, loop).map((p, f) => {
    if (s.keys[f]) return s.keys[f]; const q = controls(p, true) as Pt[], sum = (i: 0 | 1, by: (k: number) => number) => q.reduce((t, x, k) => t + x[i] * by(k), 0) / N, c: Pt = [sum(0, () => 1), sum(1, () => 1)], at: Pt = [r5(c[0] / W), r5(c[1] / H)];
    if (s.shape === 'point' || s.shape === 'text') return { ...eased[f]!, at } as Where;
    // The ring's own long and short ways: what's left of it once each point's weighed by how far round it is.
    const u: Pt = [2 * sum(0, (k) => ROUND[k]![0]), 2 * sum(1, (k) => ROUND[k]![0])], v: Pt = [2 * sum(0, (k) => ROUND[k]![1]), 2 * sum(1, (k) => ROUND[k]![1])], rx = Math.hypot(...u), ry = Math.hypot(...v), by = turned(...u);
    return (s.shape === 'ellipse' ? { at, r: [r5(rx / W), r5(ry / H)], ...by } : { from: [r5((c[0] - rx) / W), r5((c[1] - ry) / H)], to: [r5((c[0] + rx) / W), r5((c[1] + ry) / H)], ...by }) as Where;
  });
}
