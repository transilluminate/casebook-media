import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bent } from '../draw/bend.ts';
import { away, cornersOf, evenly, fitted, pointed, type Fitted } from '../draw/fit.ts';
import { curve } from '../draw/track.js';

type P = [number, number];
const round = (r: number, n = 200): P[] => Array.from({ length: n }, (_, i) => { const t = (i * 2 * Math.PI) / n; return [100 + r * Math.cos(t), 100 + r * Math.sin(t)]; }), square = evenly([[0, 0], [60, 0], [60, 40], [0, 40]], 1);
const line = (f: Fitted) => bent({ points: f.points, smooth: true, handles: Object.fromEntries(f.handles.entries()) }, true), worst = (p: P[], c: P[]) => Math.max(...p.map((q) => away(q, c)));

test('even steps, all the way round', () => { assert.ok(Math.abs(square.length - 200) <= 1); square.forEach((a, i) => { const b = square[(i + 1) % square.length]!; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.1); }); });
test('corners are found where there are some, once each', () => { assert.equal(cornersOf(square, 4).length, 4); assert.equal(cornersOf(evenly(round(30), 1), 4).length, 0); });
test('a circle is four points and close to it; a square is its corners, and square', () => {
  const c = fitted(round(30), 0.5, 4); assert.equal(c.points.length, 4); assert.ok(worst(round(30), line(c)) < 0.7);
  const s = fitted(square, 0.5, 4); assert.equal(s.points.length, 4); assert.ok(worst(square, line(s)) < 1.2);
});
test('a sudden turn is kept, and what’s round is smooth on either side of it', () => {
  // A teardrop: round, coming to a point.
  const drop = evenly([...round(30).filter(([x]) => x < 115), [180, 100]].sort((a, b) => Math.atan2(a[1]! - 100, a[0]! - 101) - Math.atan2(b[1]! - 100, b[0]! - 101)) as P[], 1), f = fitted(drop, 0.6, 4); assert.ok(f.points.length <= 8); assert.ok(f.points.some((p) => Math.hypot(p[0] - 180, p[1] - 100) < 1.5)); assert.ok(worst(drop, line(f)) < 1.5);
});
test('points alone crowd in where it turns', () => { const p = pointed(square, 0.8), by = (x: number, y: number) => Math.min(...p.map((q) => Math.hypot(q[0] - x, q[1] - y))); assert.ok(p.length <= 30); assert.ok(worst(square, curve(p, true) as P[]) < 2.5); for (const [x, y] of [[0, 0], [60, 0], [60, 40], [0, 40]] as P[]) assert.ok(by(x, y) < 3.5); });
