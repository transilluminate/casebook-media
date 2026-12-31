import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentOf, squareOf } from '../draw/film.ts';
import { piecesOf } from '../draw/mask.ts';

test('a tall picture is shrunk to the middle of a black square, and keeps its brightness', () => {
  const w = 40, h = 80, px = new Uint8ClampedArray(w * h * 4).fill(200), s = squareOf(px, w, h, 16), at = (x: number, y: number) => s[y * 16 + x]!;
  assert.equal(at(1, 8), 0); assert.equal(at(14, 8), 0); assert.ok(Math.abs(at(8, 8) - 200) < 0.01); assert.ok(Math.abs(at(6, 5) - 200) < 0.01);
});

// Two long bones side by side, 12 wide, touching at the foot. The second has a faint band across its shaft, as a model gives when unsure.
const n = 96, bones = (band: number) => Float32Array.from({ length: n * n }, (_, i) => {
  const x = i % n, y = Math.floor(i / n); if (y < 10 || y > 85) return -0.5;
  if ((x >= 20 && x < 32) || (x >= 36 && x < 48)) return x >= 36 && y >= 44 && y < 47 ? band : 0.5;
  return x >= 32 && x < 36 && y > 75 ? 0.1 : -0.5;
});
const tall = (p: [number, number][]) => Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]));
test('bones that touch come apart, but one bone is never cut across', () => {
  for (const band of [0.5, 0.25, 0.15, 0.05]) { const p = piecesOf(bones(band), n, [0.2, 0.3, 0.4], true); assert.equal(p.length, 2, `band ${band}`); for (const q of p) assert.ok(tall(q.points) > 0.7, `band ${band}`); }
});
test('a sliver goes back to the bone it came off', () => {
  // Three finger bones in a line, the last with a thin slice nearly off its end.
  const f = Float32Array.from({ length: n * n }, (_, i) => { const x = i % n, y = Math.floor(i / n); return x < 40 || x >= 52 || y < 6 || y >= 90 ? -0.5 : [30, 31, 58, 59, 84, 85].includes(y) ? 0.1 : 0.5; });
  assert.equal(piecesOf(f, n, [0.2, 0.3]).length, 3);
});
test('a plain border is found, a letter in it is ignored, and a picture that fills its frame is left alone', () => {
  const w = 200, h = 160, of = (f: (x: number, y: number) => number) => { const p = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) p.fill(f(i % w, Math.floor(i / w)), i * 4, i * 4 + 4); return p; }, inside = (x: number, y: number) => x >= 60 && x < 140 && y >= 40 && y < 120;
  for (const [ground, thing] of [[0, 150], [255, 90]] as const) { const c = contentOf(of((x, y) => (inside(x, y) || (x > 5 && x < 11 && y > 5 && y < 13) ? thing : ground)), w, h)!; [0.28, 0.23, 0.44, 0.54].forEach((v, i) => assert.ok(Math.abs(c[i]! - v) < 0.011, `${ground}: ${c}`)); }
  assert.equal(contentOf(of((x, y) => (x * 7 + y * 13) % 256), w, h), null); assert.equal(contentOf(of(() => 0), w, h), null);
});
