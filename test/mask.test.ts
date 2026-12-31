import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outlineOf, outlinesOf, piecesOf } from '../draw/mask.ts';
import { bent } from '../draw/bend.ts';
import { curve } from '../draw/track.js';
import type { Edge } from '../draw/mask.ts';

const N = 256, all = [0, 0, 1, 1] as const;
const scores = (f: (x: number, y: number) => number) => Float32Array.from({ length: N * N }, (_, i) => f(((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N) * N * 4);
const disc = (cx: number, cy: number, r: number) => (x: number, y: number) => r - Math.hypot(x - cx, y - cy);
const area = (p: [number, number][]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
/** As it's drawn. */
const line = (e: Edge) => bent({ points: e.points, smooth: true, ...(e.handles && { handles: Object.fromEntries(e.handles.entries()) }) }, true);
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) < by, `${a} should be within ${by} of ${b}`);

test('a round thing gets a round outline, in the right place, with few points', () => {
  const e = outlineOf(scores(disc(0.4, 0.6, 0.2)), N, all, 1)!; assert.ok(e.points.length <= 12);
  for (const [x, y] of line(e)) near(Math.hypot(x - 0.4, y - 0.6), 0.2, 0.004);
  near(area(line(e)), Math.PI * 0.04, 0.002);
});
test('a wide picture: points are spaced as seen, and still land in the right place', () => {
  const e = outlineOf(scores(disc(0.5, 0.5, 0.25)), N, all, 2)!; for (const [x, y] of line(e)) near(Math.hypot(x - 0.5, y - 0.5), 0.25, 0.01);
});
test('the piece in the box is the one kept, its holes filled', () => {
  const two = scores((x, y) => Math.max(disc(0.25, 0.25, 0.2)(x, y), disc(0.75, 0.75, 0.1)(x, y))), p = outlineOf(two, N, [0.6, 0.6, 0.9, 0.9], 1)!; for (const [x, y] of p.points) near(Math.hypot(x - 0.75, y - 0.75), 0.1, 0.01);
  const ring = outlineOf(scores((x, y) => 0.05 - Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.2)), N, all, 1)!; near(area(line(ring)), Math.PI * 0.0625, 0.004);
});
test('something running off the picture still closes', () => { const e = outlineOf(scores(disc(0, 0.5, 0.3)), N, all, 1)!; for (const [x, y] of e.points) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1); near(area(line(e)), (Math.PI * 0.09) / 2, 0.01); });
test('nothing there, a speck, or something elsewhere: no outline', () => {
  assert.equal(outlineOf(scores(() => -1), N, all, 1), null); assert.equal(outlineOf(scores(disc(0.5, 0.5, 0.004)), N, all, 1), null);
  assert.equal(outlineOf(scores(disc(0.5, 0.5, 0.45)), N, [0.45, 0.45, 0.55, 0.55], 1), null);
});
test('the likeliest comes first, and the same thing isn’t offered twice', () => {
  const g = [disc(0.5, 0.5, 0.1), disc(0.5, 0.5, 0.3), disc(0.5, 0.5, 0.302)].map(scores), got = outlinesOf(g, [0.4, 0.8, 0.9], N, all, 1);
  assert.equal(got.length, 2); near(area(line(got[0]!)), Math.PI * 0.091, 0.004); near(area(line(got[1]!)), Math.PI * 0.01, 0.002);
});
test('a gap right through something is kept as a gap; a speck isn’t', () => {
  const N = 256, s = Float32Array.from({ length: N * N }, (_, i) => { const x = i % N, y = Math.floor(i / N); return Math.min(80 - Math.hypot(x - 128, y - 128), Math.hypot(x - 140, y - 120) - 24, Math.hypot(x - 90, y - 150) - 2) / 80; }), [p, ...rest] = piecesOf(s, N);
  assert.equal(rest.length, 0); assert.equal(p!.holes.length, 1); assert.ok(p!.holes[0]!.every(([x, y]) => Math.abs(Math.hypot(x - 140.5 / N, y - 120.5 / N) - 24 / N) < 0.012));
});
test('a box has four corners and straight sides; for a clip it’s points alone, on the same line', () => {
  const box = scores((x, y) => Math.min(0.25 - Math.abs(x - 0.5), 0.15 - Math.abs(y - 0.5))), e = outlineOf(box, N, all, 1)!, p = outlineOf(box, N, all, 1, true)!; assert.ok(e.points.length <= 8, `${e.points.length} points`);
  for (const c of [[0.25, 0.35], [0.75, 0.35], [0.75, 0.65], [0.25, 0.65]]) assert.ok(e.points.some(([x, y]) => Math.hypot(x - c[0]!, y - c[1]!) < 0.012)); near(area(line(e)), 0.15, 0.003);
  assert.equal(p.handles, undefined); near(area(curve(p.points, true)), 0.15, 0.004);
});
test('where there’s no clear edge the line doesn’t wander; where there is, it keeps its shape', () => {
  const wobble = (y: number) => 0.02 * Math.sin(y * 150), length = (p: [number, number][]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0);
  const half = (k: number) => scores((x, y) => Math.min(0.3 - Math.abs(y - 0.5), x - 0.3 + wobble(y), 0.7 - x) * k); assert.ok(length(line(outlineOf(half(4), N, all, 1)!)) > 2.4); assert.ok(length(line(outlineOf(half(0.05), N, all, 1)!)) < 2.2);
});
