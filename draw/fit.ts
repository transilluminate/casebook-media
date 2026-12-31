/**
 * A closed line of many short steps, drawn again as a few curves: what a pen tool would give. Where it turns sharply there's
 * a corner, and between corners each curve goes as far as it can while staying close (Schneider's method, from Graphics
 * Gems). Units are the line's own, whatever they are, so long as across is as long as down.
 */
import type { Pt } from './surface.ts';
import { curve } from './track.js';

/** Each point, and its two handles from there: before and after, across and down. All noughts is a corner with nothing to it. */
export interface Fitted { points: Pt[]; handles: Hands[] }
export type Hands = [number, number, number, number];
type Four = [Pt, Pt, Pt, Pt];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]], dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1], long = (a: Pt) => Math.hypot(a[0], a[1]), along = (a: Pt, d: Pt, k: number): Pt => [a[0] + d[0] * k, a[1] + d[1] * k];
const unit = (a: Pt): Pt => { const l = long(a) || 1; return [a[0] / l, a[1] / l]; };
const at = ([a, b, c, d]: Four, t: number): Pt => { const u = 1 - t, [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]]; };

/** The same line in even steps. */
export function evenly(p: Pt[], step: number): Pt[] {
  const q = [...p, p[0]!], far = [0]; for (let i = 1; i < q.length; i++) far.push(far[i - 1]! + long(sub(q[i]!, q[i - 1]!)));
  const all = far.at(-1)!, n = Math.max(8, Math.round(all / step)), out: Pt[] = [];
  for (let k = 0, i = 1; k < n; k++) { const t = (all * k) / n; while (i < far.length - 1 && far[i]! < t) i++; const w = (t - far[i - 1]!) / (far[i]! - far[i - 1]! || 1); out.push(along(q[i - 1]!, sub(q[i]!, q[i - 1]!), w)); }
  return out;
}
/**
 * Where a line in even steps turns sharply: by more than `least` degrees between the way it comes in and the way it goes
 * out, each taken over `reach` steps. One to a turn, at its sharpest.
 */
export function cornersOf(p: Pt[], reach: number, least = 50): number[] {
  const n = p.length, get = (i: number) => p[((i % n) + n) % n]!, turn = p.map((q, i) => { const a = sub(q, get(i - reach)), b = sub(get(i + reach), q); return Math.abs((Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b)) * 180) / Math.PI); });
  return turn.flatMap((t, i) => { if (t < least) return []; for (let k = -reach; k <= reach; k++) { const o = turn[(i + k + n) % n]!; if (o > t || (o === t && k < 0)) return []; } return [i]; });
}
/** One curve as near as can be to a stretch of the line, leaving and arriving in the directions given. t: how far along it each point is. */
function best(p: Pt[], t: number[], out: Pt, into: Pt): Four {
  const a = p[0]!, z = p.at(-1)!; let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  p.forEach((q, i) => {
    const s = t[i]!, u = 1 - s, b1 = 3 * u * u * s, b2 = 3 * u * s * s, k0 = u * u * u + b1, k1 = b2 + s * s * s, A: Pt = [out[0] * b1, out[1] * b1], B: Pt = [into[0] * b2, into[1] * b2], left: Pt = [q[0] - a[0] * k0 - z[0] * k1, q[1] - a[1] * k0 - z[1] * k1];
    c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B); x0 += dot(A, left); x1 += dot(B, left);
  });
  const det = c00 * c11 - c01 * c01, far = long(sub(z, a)); let l = det ? (x0 * c11 - x1 * c01) / det : 0, r = det ? (c00 * x1 - c01 * x0) / det : 0;
  // Handles that point backwards, or are too long for the line (a half circle's are 0.42 of it), tie a knot in it: then a third of the way is safe.
  const most = p.slice(1).reduce((s, q, i) => s + long(sub(q, p[i]!)), 0); if (!(l > far * 1e-3) || !(r > far * 1e-3) || l > most * 0.6 || r > most * 0.6) l = r = far / 3;
  return [a, along(a, out, l), along(z, into, r), z];
}
/** Each point's nearest place on the curve, a step closer than it was. */
const closer = (c: Four, p: Pt[], t: number[]) => p.map((q, i) => {
  const s = t[i]!, u = 1 - s, [a, b, d, e] = c, off = sub(at(c, s), q), one = [0, 1].map((k) => 3 * (u * u * (b[k]! - a[k]!) + 2 * u * s * (d[k]! - b[k]!) + s * s * (e[k]! - d[k]!))) as Pt, two = [0, 1].map((k) => 6 * (u * (d[k]! - 2 * b[k]! + a[k]!) + s * (e[k]! - 2 * d[k]! + b[k]!))) as Pt, by = dot(one, one) + dot(off, two);
  return by ? Math.max(0, Math.min(1, s - dot(off, one) / by)) : s;
});
function stretch(p: Pt[], out: Pt, into: Pt, within: number): Four[] {
  if (p.length < 3) { const [a, z] = [p[0]!, p.at(-1)!], l = long(sub(z, a)) / 3; return [[a, along(a, out, l), along(z, into, l), z]]; }
  const far = [0]; for (let i = 1; i < p.length; i++) far.push(far[i - 1]! + long(sub(p[i]!, p[i - 1]!))); let t = far.map((f) => f / (far.at(-1)! || 1)), split = p.length >> 1, c!: Four;
  for (let go = 0; go < 8; go++) {
    c = best(p, t, out, into); let worst = 0; p.forEach((q, i) => { const d = long(sub(at(c, t[i]!), q)); if (d > worst) { worst = d; split = i; } });
    if (worst <= within) return [c]; if (worst > within * 5) break; t = closer(c, p, t);
  }
  split = Math.max(1, Math.min(p.length - 2, split)); const way = tangent(p, split, 3);
  return [...stretch(p.slice(0, split + 1), out, [-way[0], -way[1]], within), ...stretch(p.slice(split), way, into, within)];
}
/** Which way a line's going at one of its points, from those either side. */
const tangent = (p: Pt[], i: number, k: number): Pt => unit(sub(p[Math.min(p.length - 1, i + k)]!, p[Math.max(0, i - k)]!));

/**
 * @param line closed, in any small steps.
 * @param within how far a curve may stray from it.
 * @param reach how much of the line either side says whether there's a corner: about as big as the smallest thing that's really there.
 */
export function fitted(line: Pt[], within: number, reach: number): Fitted {
  const step = Math.min(1, reach / 4), p = evenly(line, step), n = p.length, k = Math.max(2, Math.round(reach / step)), sharp = cornersOf(p, k);
  const ends = sharp.map((i) => ({ i, sharp: true })), through = (i: number) => unit(sub(p[(i + 3) % n]!, p[(i - 3 + n) % n]!));
  const run = (all: { i: number; sharp: boolean }[]) => all.flatMap((s, k) => {
    const e = all[(k + 1) % all.length]!, many = ((e.i - s.i + n - 1) % n) + 1, q = Array.from({ length: many + 1 }, (_, j) => p[(s.i + j) % n]!), j = Math.min(3, many), into = through(e.i);
    return stretch(q, s.sharp ? unit(sub(q[j]!, q[0]!)) : through(s.i), e.sharp ? unit(sub(q[many - j]!, q[many]!)) : [-into[0], -into[1]], within);
  });
  // With no corner it has to start somewhere: where it's straightest, going the same way out as in.
  const flat = () => p.map((_, i) => { const a = sub(p[i]!, p[(i - k + n) % n]!), b = sub(p[(i + k) % n]!, p[i]!); return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b))); }).reduce((b, v, i, all) => (v < all[b]! ? i : b), 0);
  let pieces = run(ends.length ? ends : [{ i: flat(), sharp: false }]);
  // Fewer than four and there's too little to take hold of.
  if (pieces.length < 4) { const from = ends[0]?.i ?? 0, more = [0, 1, 2, 3].map((q) => ({ i: Math.round(from + (q * n) / 4) % n, sharp: false })).filter((m) => !ends.some((e) => Math.min(Math.abs(e.i - m.i), n - Math.abs(e.i - m.i)) < n / 10)); pieces = run([...ends, ...more].sort((a, b) => a.i - b.i)); }
  return { points: pieces.map((c) => c[0]), handles: pieces.map((c, i): Hands => { const was = pieces[(i - 1 + pieces.length) % pieces.length]!; return [...sub(was[2], c[0]), ...sub(c[1], c[0])]; }) };
}

/** How far a place is from a closed line. */
export function away([x, y]: Pt, c: Pt[]) {
  let least = Infinity;
  for (let i = 0; i < c.length; i++) { const [ax, ay] = c[i]!, [bx, by] = c[(i + 1) % c.length]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); least = Math.min(least, (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2); }
  return Math.sqrt(least);
}
/**
 * The same line as points alone, for an outline on a clip: those have no handles, only the curve that goes through them
 * (track.js). So the points themselves crowd in where it turns, and thin out where it runs straight.
 */
export function pointed(line: Pt[], within: number, most = 30): Pt[] {
  const p = evenly(line, 1), n = p.length, k = 4, bend = p.map((_, i) => { const a = sub(p[i]!, p[(i - k + n) % n]!), b = sub(p[(i + k) % n]!, p[i]!); return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b))); });
  // Spread along the line a little, so that points close together ease into points far apart.
  const wide = 6, soft = bend.map((_, i) => { let s = 0, w = 0; for (let j = -wide; j <= wide; j++) { const g = Math.exp((-j * j) / 18); s += g * bend[(i + j + n) % n]!; w += g; } return s / w; }), peak = bend.reduce((b, v, i) => (v > bend[b]! ? i : b), 0);
  let got: Pt[] = p, least = Infinity;
  for (let count = 8; count <= most; count += count < 14 ? 2 : 3) for (const pull of [0, 2, 5]) {
    const need = soft.map((b) => 1 + pull * b), all = need.reduce((a, b) => a + b, 0), out: Pt[] = []; let sum = 0;
    // From the sharpest turn, so there's a point right on it.
    for (let i = 0; i < n && out.length < count; i++) { if (sum >= (all * out.length) / count - 1e-9) out.push(p[(peak + i) % n]!); sum += need[(peak + i) % n]!; }
    const c = curve(out, true) as Pt[], off = p.map((q) => away(q, c)).sort((a, b) => a - b), worst = off[Math.floor(n * 0.97)]!; if (worst < least * 0.97) [got, least] = [out, worst];
    if (least < within) return got;
  }
  return got;
}
