/**
 * Turns what the tracing model gives (a small square of scores, above zero where it thinks the thing is) into an outline
 * a person can adjust: one smooth closed line with as few points as will do. No dependencies: runs in a browser or in Node.
 */
import type { Pt } from './surface.ts';
import { fitted, pointed, type Hands } from './fit.ts';

/** A closed line, in fractions of the picture, and how it bends at each point. Left out, it's a smooth one through them. */
export interface Edge { points: Pt[]; handles?: Hands[] }
export interface Traced extends Edge { mask: Uint8Array }
/** One piece of something: a line round it, and round each gap in it. */
export interface Piece extends Edge { holes: Pt[][]; /** As handles, for each hole. */ bends?: Hands[][] }
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

function soften(a: Float32Array, n: number) {
  const pass = (s: Float32Array, dx: number, dy: number) => { const o = new Float32Array(n * n), at = (x: number, y: number) => s[Math.max(0, Math.min(n - 1, y)) * n + Math.max(0, Math.min(n - 1, x))]!; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[y * n + x] = (at(x - dx, y - dy) + 2 * at(x, y) + at(x + dx, y + dy)) / 4; return o; };
  return pass(pass(a, 1, 0), 0, 1);
}
/** How fast the scores climb, in a cell, over an edge the tracing model can really see. */
const CLEAR = 1.5;
/** Smoothed where there's no clear edge, and only there: a line through somewhere with nothing to follow wanders, and all its wandering is noise. */
function settled(a: Float32Array, n: number) {
  let b = a; for (let k = 0; k < 20; k++) b = soften(b, n); const o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, climb = Math.hypot(b[y * n + Math.min(n - 1, x + 1)]! - b[y * n + Math.max(0, x - 1)]!, b[Math.min(n - 1, y + 1) * n + x]! - b[Math.max(0, y - 1) * n + x]!) / 2, clear = Math.min(1, climb / CLEAR); o[i] = clear * a[i]! + (1 - clear) * b[i]!; }
  return o;
}
/** Joined-up regions of the cells that pass, side to side and up and down. Region 0 is everything that doesn't. */
function regions(on: (i: number) => boolean, n: number) {
  const of = new Int32Array(n * n), sizes = [0];
  for (let i = 0; i < n * n; i++) {
    if (of[i] || !on(i)) continue;
    const id = sizes.length, stack = [i]; let size = 0; of[i] = id;
    while (stack.length) { const c = stack.pop()!, x = c % n; size++; for (const [k, ok] of [[c - 1, x > 0], [c + 1, x < n - 1], [c - n, c >= n], [c + n, c < n * (n - 1)]] as const) if (ok && !of[k] && on(k)) { of[k] = id; stack.push(k); } }
    sizes.push(size);
  }
  return { of, sizes };
}
/** The line where the scores cross zero, all the way round, in cells. The scores must be below zero all along the edge. */
function edge(f: Float32Array, n: number): Pt[] {
  const next = new Map<string, [string, Pt]>(), v = (x: number, y: number) => f[y * n + x]!;
  // Each side of a cell the line crosses has a name, so neighbouring cells agree on it. Inside is kept on the left.
  const cross = (x: number, y: number, side: number): [string, Pt] => {
    const [ax, ay, bx, by] = side === 0 ? [x, y, x + 1, y] : side === 1 ? [x + 1, y, x + 1, y + 1] : side === 2 ? [x, y + 1, x + 1, y + 1] : [x, y, x, y + 1], a = v(ax, ay), t = a / (a - v(bx, by));
    return [`${ax},${ay},${bx},${by}`, [ax + (bx - ax) * t, ay + (by - ay) * t]];
  };
  const WAY: Record<number, [number, number][]> = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const c = (v(x, y) > 0 ? 1 : 0) | (v(x + 1, y) > 0 ? 2 : 0) | (v(x + 1, y + 1) > 0 ? 4 : 0) | (v(x, y + 1) > 0 ? 8 : 0);
    for (const [from, to] of WAY[c] ?? []) { const [a, p] = cross(x, y, from), [b] = cross(x, y, to); next.set(a, [b, p]); }
  }
  let best: Pt[] = [];
  while (next.size) { const loop: Pt[] = []; let at = next.keys().next().value as string; for (let s = next.get(at); s; s = next.get(at)) { loop.push(s[1]); next.delete(at); at = s[0]; } if (loop.length > best.length) best = loop; }
  return best;
}
/** Which cells a closed line goes round. */
function inside(p: Pt[], n: number) {
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) {
    const xs: number[] = [];
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); });
    xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k]!)); x <= Math.min(n - 1, xs[k + 1]!); x++) out[y * n + x] = 1;
  }
  return out;
}
export function alike(a: Uint8Array, b: Uint8Array) { let both = 0, either = 0; for (let i = 0; i < a.length; i++) { both += a[i]! & b[i]!; either += a[i]! | b[i]!; } return either ? both / either : 1; }

/**
 * @param scores n × n of them, for the whole picture squeezed square.
 * @param box where the person said to look, in fractions.
 * @param aspect the picture's width over its height, so points are spaced evenly as seen.
 * @param plain points alone, with no handles.
 */
export function outlineOf(scores: Float32Array, n: number, box: Box, aspect: number, plain = false): Traced | null {
  const f = soften(settled(scores, n), n), { of, sizes } = regions((i) => f[i]! > 0, n), held = new Int32Array(sizes.length);
  for (let y = Math.floor(box[1] * n); y < Math.min(n, box[3] * n); y++) for (let x = Math.floor(box[0] * n); x < Math.min(n, box[2] * n); x++) held[of[y * n + x]!]!++;
  held[0] = 0; let id = 0; held.forEach((h, i) => { if (h > held[id]!) id = i; });
  // Too small to be anything, or mostly somewhere the person didn't point.
  if (!id || sizes[id]! < 12 || held[id]! < sizes[id]! / 2) return null;
  return traceRound(f, n, of, id, aspect, plain);
}
/** One region, its holes filled, as a line round it. */
function traceRound(f: Float32Array, n: number, of: Int32Array, id: number, aspect: number, plain = false, within?: Box): Traced | null {
  // Holes are whatever outside can't reach.
  const gaps = regions((i) => of[i] !== id, n), out = new Set<number>(); for (let i = 0; i < n; i++) for (const k of [i, n * (n - 1) + i, i * n, i * n + n - 1]) if (of[k] !== id) out.add(gaps.of[k]!);
  const N = n + 2, one = new Float32Array(N * N).fill(-1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; one[(y + 1) * N + x + 1] = of[i] === id ? f[i]! : out.has(gaps.of[i]!) ? Math.min(f[i]!, -1e-3) : 1; }
  const line = edge(one, N).map(([x, y]): Pt => [(x - 0.5) * aspect, y - 0.5]); if (line.length < 8) return null;
  const back = (p: Pt[]) => p.map(([x, y]): Pt => [x / aspect - 0.5, y - 0.5]), round = drawn(line, n, aspect, plain, within);
  return round && { ...round, mask: inside(back(line), n) };
}
/** Gaps right through a region big enough to mean something, such as the one in a hip bone, each as a line round it. */
function holesIn(f: Float32Array, n: number, of: Int32Array, id: number, size: number, within?: Box): Edge[] {
  const gaps = regions((i) => of[i] !== id, n), out = new Set<number>(); for (let i = 0; i < n; i++) for (const k of [i, n * (n - 1) + i, i * n, i * n + n - 1]) if (of[k] !== id) out.add(gaps.of[k]!);
  return gaps.sizes.flatMap((s, g) => {
    if (!g || out.has(g) || s < Math.max(60, size * 0.015)) return [];
    const N = n + 2, one = new Float32Array(N * N).fill(-1); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; one[(y + 1) * N + x + 1] = gaps.of[i] === g ? Math.max(1e-3, -f[i]!) : Math.min(-1e-3, -f[i]!); }
    const p = drawn(edge(one, N).map(([x, y]): Pt => [x - 0.5, y - 0.5]), n, 1, false, within); return p ? [p] : [];
  });
}
/** Close enough: well under one of the model's own cells. And about the size of the smallest corner it can show. */
const WITHIN = 0.8, CORNER = 4;
/** A line round something, kept on the picture (or the part of its square that the picture has), as few curves or as points alone. In fractions. */
function drawn(line: Pt[], n: number, aspect: number, plain = false, [x0, y0, x1, y1]: Box = [0, 0, 1, 1]): Edge | null {
  const on = line.map(([x, y]): Pt => [Math.max(x0 * n * aspect, Math.min(x1 * n * aspect, x)), Math.max(y0 * n, Math.min(y1 * n, y))]), part = ([x, y]: Pt): Pt => [x / aspect / n, y / n]; if (on.length < 8) return null;
  const keep = ([x, y]: Pt): Pt => [Math.max(x0, Math.min(x1, x)), Math.max(y0, Math.min(y1, y))]; if (plain) return { points: pointed(on, WITHIN).map((p) => keep(part(p))) };
  const f = fitted(on, WITHIN, CORNER); return { points: f.points.map((p) => keep(part(p))), handles: f.handles.map(([a, b, c, d]) => [...part([a, b]), ...part([c, d])]) };
}
/** How far a join may lean along a bone and still be a cut across it: about 45 degrees. */
const ACROSS = 0.7;
/** A piece this much smaller than the middling one, and touching another, is a sliver of it. */
const SLIVER = 0.35;
/** Which way some cells lie (a unit vector along them), and how many times longer than wide they are. */
function lie(cells: number[], n: number) {
  const m = cells.length, mx = cells.reduce((t, i) => t + (i % n), 0) / m, my = cells.reduce((t, i) => t + Math.floor(i / n), 0) / m; let a = 0.08, b = 0, c = 0.08;
  for (const i of cells) { const x = (i % n) - mx, y = Math.floor(i / n) - my; a += (x * x) / m; b += (x * y) / m; c += (y * y) / m; }
  const mid = (a + c) / 2, off = Math.hypot((a - c) / 2, b), way = Math.atan2(2 * b, a - c) / 2; return { x: Math.cos(way), y: Math.sin(way), slim: Math.sqrt((mid + off) / (mid - off)) };
}
/**
 * Every piece worth having, biggest first: both lungs, say. Specks are left.
 * @param cuts for bones that touch, such as those of a hand: scores to raise the bar to, step by step. Where a piece comes
 *   apart, its parts are kept, and each grows back out till it meets the edge or its neighbour.
 * @param shafts for long bones side by side. Neighbours touch along their sides. A join that runs straight across a long piece
 *   is a cut through one bone, so it's undone, even if that leaves two bones joined. Slivers go back too, whatever the bone.
 * @param within the part of the square the picture has, if it hasn't all of it: left, top, right, bottom.
 */
export function piecesOf(scores: Float32Array, n: number, cuts: number[] = [], shafts = false, within?: Box, most = 20): Piece[] {
  const f = cuts.length ? scores : soften(scores, n), { of, sizes } = regions((i) => f[i]! > 0, n), cells = (g: ReturnType<typeof regions>, least: number) => { const c = g.sizes.map((): number[] => []); g.of.forEach((id, i) => { if (id) c[id]!.push(i); }); return c.filter((x) => x.length >= least); };
  if (cuts.length) {
    let parts = cells({ of, sizes }, 1);
    for (const cut of cuts) parts = parts.flatMap((p) => { const mine = new Set(p), split = cells(regions((i) => mine.has(i) && f[i]! > cut, n), 10); return split.length > 1 ? split : [p]; });
    of.fill(0); sizes.length = 1; parts.forEach((p) => { p.forEach((i) => { of[i] = sizes.length; }); sizes.push(p.length); });
    for (let front = parts.flat(); front.length; ) {
      const next: number[] = [];
      for (const i of front) { const x = i % n; for (const [k, ok] of [[i - 1, x > 0], [i + 1, x < n - 1], [i - n, i >= n], [i + n, i < n * (n - 1)]] as const) if (ok && !of[k] && f[k]! > 0) { of[k] = of[i]!; sizes[of[i]!]!++; next.push(k); } }
      front = next;
    }
    for (;;) {
      const now = new Map(cells({ of, sizes }, 1).map((c) => [of[c[0]!]!, c])), joins = new Map<string, number[]>(), middling = [...now.values()].map((c) => c.length).sort((a, b) => a - b)[now.size >> 1]!;
      of.forEach((a, i) => { for (const k of [i % n < n - 1 ? i + 1 : i, i + n < n * n ? i + n : i]) { const b = of[k]!; if (a && b && a !== b) { const key = `${Math.min(a, b)},${Math.max(a, b)}`; joins.set(key, [...(joins.get(key) ?? []), i, k]); } } });
      const met = [...joins].map(([key, j]) => {
        const pair = key.split(',').map(Number) as [number, number], way = lie(j, n), along = Math.min(...pair.map((id) => { const p = lie(now.get(id)!, n); return p.slim < 1.5 ? 1 : Math.abs(p.x * way.x + p.y * way.y); }));
        return { pair, along, long: j.length, least: Math.min(...pair.map((id) => sizes[id]!)) };
      });
      const cut = (shafts && met.filter((m) => m.along <= ACROSS).sort((a, b) => a.along - b.along)[0]) || met.filter((m) => m.least < middling * SLIVER).sort((a, b) => a.least - b.least || b.long - a.long)[0];
      if (!cut) break;
      const [a, b] = cut.pair; for (const i of now.get(b)!) of[i] = a; sizes[a]! += sizes[b]!; sizes[b] = 0;
    }
  }
  const big = Math.max(0, ...sizes.slice(1));
  return sizes.map((size, id) => ({ size, id })).filter((r) => r.id && r.size >= Math.max(16, big * 0.04)).sort((a, b) => b.size - a.size).slice(0, most).flatMap(({ id, size }) => { const t = traceRound(f, n, of, id, 1, false, within), holes = cuts.length ? [] : holesIn(f, n, of, id, size, within); return t ? [{ points: t.points, ...(t.handles && { handles: t.handles }), holes: holes.map((h) => h.points), ...(holes.length && { bends: holes.map((h) => h.handles!) }) }] : []; });
}
/** The model's few guesses as outlines, its favourite first, leaving out any that say the same thing twice. */
export function outlinesOf(guesses: Float32Array[], sure: number[], n: number, box: Box, aspect: number, plain = false): Edge[] {
  const kept: Traced[] = [];
  for (const i of guesses.map((_, k) => k).sort((a, b) => sure[b]! - sure[a]!)) { const t = outlineOf(guesses[i]!, n, box, aspect, plain); if (t && !kept.some((k) => alike(k.mask, t.mask) > 0.92)) kept.push(t); }
  return kept.map(({ mask: _, ...e }) => e);
}
