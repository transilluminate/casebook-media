/**
 * How a line bends through its points. Each point has two handles, as in any drawing app: where the line heads as it
 * leaves, and where it came from. Nobody has to set them. Left alone, a smooth line's follow from the points either side,
 * and a straight line's are nothing, which makes a corner. Everything here is in fractions, so it holds at any size.
 */
import { cornersOf, evenly, fitted } from './fit.ts';
import type { Pt } from './surface.ts';
import { PER } from './track.js';

export interface Bent { points: Pt[]; smooth?: boolean | undefined; handles?: Record<string, [number, number, number, number]> | undefined; hidden?: number[] | undefined }
type Four = [number, number, number, number];
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** A point's handles, from the point: before and after. The same curve as track.js's, till someone moves one. */
export function handlesAt(s: Bent, i: number, closed: boolean): Four {
  const set = s.handles?.[i]; if (set) return set; if (!s.smooth) return [0, 0, 0, 0];
  const p = s.points, n = p.length, at = (k: number) => (closed ? p[(k + n) % n]! : p[Math.max(0, Math.min(n - 1, k))]!), a = at(i - 1), b = at(i + 1), x = (b[0] - a[0]) / 6, y = (b[1] - a[1]) / 6;
  return [-x, -y, x, y];
}
/** Whether it's drawn as a curve, with PER places along it for each point, or as its points alone. */
export const curved = (s: Bent) => !!s.smooth || !!s.handles;
export function bent(s: Bent, closed: boolean): Pt[] {
  const p = s.points, n = p.length; if (!curved(s)) return p; const h = p.map((_, i) => handlesAt(s, i, closed)), out: Pt[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, a = p[i]!, d = p[j]!, b = [a[0] + h[i]![2], a[1] + h[i]![3]], c = [d[0] + h[j]![0], d[1] + h[j]![1]];
    for (let k = 0; k < PER; k++) { const t = k / PER, u = 1 - t, at = (q: 0 | 1) => u * u * u * a[q] + 3 * u * u * t * b[q]! + 3 * u * t * t * c[q]! + t * t * t * d[q]; out.push([at(0), at(1)]); }
  }
  if (!closed) out.push(p[n - 1]!); return out;
}
const having = <T extends Bent>(s: T, handles: Record<string, Four>): T => { const { handles: _, ...rest } = s; return (Object.keys(handles).length ? { ...rest, handles } : rest) as T; };
export const isCorner = (s: Bent, i: number, closed: boolean) => handlesAt(s, i, closed).every((v) => !v);
/** A corner, or smooth again: with the line as it was going, if it hasn't been set by hand. */
export function turn<T extends Bent>(s: T, i: number, closed: boolean, corner: boolean): T {
  const { [i]: _, ...rest } = s.handles ?? {}; if (corner) return having(s, s.smooth ? { ...rest, [i]: [0, 0, 0, 0] } : rest);
  return having(s, s.smooth ? rest : { ...rest, [i]: handlesAt({ points: s.points, smooth: true }, i, closed).map(r5) as Four });
}
/** One handle put somewhere, from its point. The other swings round to stay in line with it, unless it's to go free. wide: how much wider than tall the picture is, so that a line is a line there. */
export function pull<T extends Bent>(s: T, i: number, after: boolean, [x, y]: Pt, closed: boolean, wide: number, free = false): T {
  const was = handlesAt(s, i, closed), other: Pt = after ? [was[0], was[1]] : [was[2], was[3]], long = Math.hypot(other[0] * wide, other[1]), far = Math.hypot(x * wide, y), k = far ? -long / far : 0, swung: Pt = free || !long || !far ? other : [x * k, y * k];
  return having(s, { ...s.handles, [i]: (after ? [...swung, x, y] : [x, y, ...swung]).map(r5) as Four });
}
/** With the handles kept to their points when one's added (by 1) or taken away (by -1) at k. */
export const shifted = <T extends Bent>(s: T, k: number, by: 1 | -1): T => having(s, Object.fromEntries(Object.entries(s.handles ?? {}).flatMap(([i, h]) => { const n = Number(i); return by < 0 && n === k ? [] : [[n >= k ? n + by : n, h]]; })));
/** The wobble taken out: each point eased towards the middle of those beside it, then back out a little, so it doesn't shrink. Corners and ends stay where they are. */
export function eased<T extends Bent>(s: T, closed: boolean, times = 2): T {
  if (closed && s.handles && !s.hidden?.length) return smoothed(s);
  const n = s.points.length, still = new Set(s.points.flatMap((_, i) => ((!closed && (i === 0 || i === n - 1)) || s.handles?.[i]?.every((v) => !v) ? [i] : []))); let p = s.points;
  for (let k = 0; k < times; k++) for (const f of [0.5, -0.52]) p = p.map((q, i): Pt => { if (still.has(i)) return q; const a = p[(i - 1 + n) % n]!, b = p[(i + 1) % n]!; return [q[0] + f * ((a[0] + b[0]) / 2 - q[0]), q[1] + f * ((a[1] + b[1]) / 2 - q[1])]; });
  const hold = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4;
  return { ...having(s, Object.fromEntries(Object.entries(s.handles ?? {}).filter(([i]) => still.has(Number(i))))), points: p.map(([x, y]): Pt => [hold(x), hold(y)]) };
}
/** The same for a line with handles of its own, whose points are too few and far between to say how it goes. It's the line itself that's evened out, between its corners, and then drawn again. */
function smoothed<T extends Bent>(s: T): T {
  const K = 256, p = evenly(bent(s, true).map(([x, y]): Pt => [x * K, y * K]), 1), n = p.length, sharp = cornersOf(p, 4), room = (i: number) => sharp.reduce((d, c) => Math.min(d, Math.abs(i - c), n - Math.abs(i - c)), 6);
  const even = p.map((_, i): Pt => { const w = room(i); let x = 0, y = 0; for (let j = -w; j <= w; j++) { const q = p[(i + j + n) % n]!; x += q[0]; y += q[1]; } return [x / (2 * w + 1), y / (2 * w + 1)]; }), f = fitted(even, 1, 4), on = (v: number) => Math.round(Math.max(0, Math.min(1, v / K)) * 1e4) / 1e4;
  return { ...having(s, Object.fromEntries(f.handles.map((h, i) => [i, h.map((v) => r5(v / K)) as Four]))), points: f.points.map(([x, y]): Pt => [on(x), on(y)]), smooth: true };
}
/** All curves, or all straight lines. */
export const edged = <T extends Bent>(s: T, smooth: boolean): T => { if (smooth && s.smooth) return s; const { smooth: _, handles: _h, ...rest } = s; return { ...rest, ...(smooth && { smooth: true }) } as T; };
