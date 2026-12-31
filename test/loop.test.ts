import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SLIGHT, SMOOTH, loopsOf, sketch } from '../draw/loop.ts';
import { controls, pyramid, track } from '../draw/track.js';
import { itemSchema, problemsIn, type ClipItem } from '../format/schema.ts';
import { outlinesOf, readItem } from '../format/store.ts';

type P = [number, number];
const W = 160, H = 120;
/** A speckled disc on speckle, going up and down: `y` is where it is on each frame. */
const frames = (y: number[]) => y.map((at) => { const d = new Uint8ClampedArray(W * H * 4), grain = (x: number, z: number) => { const s = Math.sin(Math.floor(x / 4) * 12.9898 + Math.floor(z / 4) * 78.233) * 43758.5453; return s - Math.floor(s); }; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const on = Math.hypot(i - 80, j - at) < 26, v = on ? 150 + 90 * grain(i, j - at) : 20 + 25 * grain(i + 500, j); d.set([v, v, v, 255], (j * W + i) * 4); } return d; });
const beat = (T: number, once: number) => Array.from({ length: T }, (_, i) => 60 + 9 * Math.sin((2 * Math.PI * i) / once) + 4 * Math.sin((4 * Math.PI * i) / once));

test('what repeats is found, once round, twice and so on, and a bad join is told from a good one', () => {
  const l = loopsOf(frames(beat(30, 8)).map((d) => sketch(d, W, H)));
  assert.deepEqual(l.rounds.map(([a, b]) => b - a + 1), [8, 16, 24]); for (const r of l.rounds) assert.ok(l.jump(...r) < 0.2);
  assert.ok(l.jump(2, 5) > SLIGHT);
  // In the same place, but on its way back: a still of each looks the same, and it's still a bad join.
  const there = [20, 24, 30, 36, 42, 48, 54, 60, 54, 48, 42, 36, 30, 24, 20, 24, 30, 36], m = loopsOf(frames(there).map((d) => sketch(d, W, H))); assert.equal(there[4], there[10]); assert.ok(m.jump(4, 9) > SMOOTH); assert.ok(m.jump(3, 16) < 0.2 + SMOOTH);
});
test('nothing is offered where nothing repeats, or it’s too short to say', () => {
  assert.deepEqual(loopsOf(frames(Array.from({ length: 24 }, (_, i) => 30 + i * 2.5)).map((d) => sketch(d, W, H))).rounds, []);
  for (const T of [2, 3, 5]) assert.deepEqual(loopsOf(frames(beat(T, 8)).map((d) => sketch(d, W, H))).rounds, []); assert.ok(Number.isFinite(loopsOf(frames([50, 52]).map((d) => sketch(d, W, H))).jump(0, 1)));
  assert.deepEqual(loopsOf(frames(Array(20).fill(60)).map((d) => sketch(d, W, H))).rounds, []);
});
const pyr = (y: number[]) => frames(y).map((d) => pyramid(d, W, H)), few = pyr(beat(12, 8)), place = (x: number, y: number): P[] => [[x, y], [x + 0.2, y]];
const at = (p: P[][], f: number) => controls(p[f]!, false)[0]!;
test('put by hand on some frames, it goes steadily between them, and round a loop back to the first', () => {
  const mark = { closed: false, moves: 'still' as const, keys: { 2: place(0.2, 0.2), 5: place(0.2, 0.5) } }, near = (a: P, x: number, y: number) => assert.ok(Math.hypot(a[0] - x * W, a[1] - y * H) < 0.01, `${a} for ${x * W},${y * H}`);
  const open = track(few, mark); near(at(open, 0), 0.2, 0.2); near(at(open, 3), 0.2, 0.3); near(at(open, 11), 0.2, 0.5);
  // Frames 2 to 7: 2 is first, 5 is set, and 6 and 7 are on the way back.
  const shut = track(few, mark, { first: 2, last: 7, round: true }); near(at(shut, 2), 0.2, 0.2); near(at(shut, 4), 0.2, 0.4); near(at(shut, 6), 0.2, 0.4); near(at(shut, 7), 0.2, 0.3); near(at(shut, 0), 0.2, 0.2); near(at(shut, 11), 0.2, 0.3); assert.equal(shut.length, 12);
  // Where the ends don't meet, it isn't led back; and one set only outside what's kept is still followed from there.
  near(at(track(few, mark, { first: 2, last: 7, round: false }), 7), 0.2, 0.5); near(at(track(few, { ...mark, keys: { 9: place(0.4, 0.4) } }, { first: 2, last: 7, round: true }), 4), 0.4, 0.4);
  near(at(track(few, { ...mark, keys: { 3: place(0.3, 0.3) } }, { first: 3, last: 4, round: true }), 4), 0.3, 0.3);
});
test('followed round a loop, it ends up where it began', () => {
  const y = beat(12, 8), ring = Array.from({ length: 10 }, (_, i): P => [(80 + 26 * Math.cos((i * Math.PI) / 5)) / W, (y[0]! + 26 * Math.sin((i * Math.PI) / 5)) / H]), p = track(few, { closed: true, moves: 'bend', keys: { 0: ring } }, { first: 0, last: 7, round: true }), mid = (f: number) => p[f]!.reduce((s, q) => s + q[1], 0) / p[f]!.length;
  for (let f = 0; f < 8; f++) assert.ok(Math.abs(mid(f) - y[f]!) < 1.5, `frame ${f}: ${mid(f)} for ${y[f]}`);
  // Set on a frame that isn't kept, it's carried to one that is, and closes just the same.
  const q = track(few, { closed: true, moves: 'bend', keys: { 0: ring } }, { first: 3, last: 10, round: true }), at = (f: number) => q[f]!.reduce((s, r) => s + r[1], 0) / q[f]!.length; for (let f = 3; f < 11; f++) assert.ok(Math.abs(at(f) - y[f]!) < 2.5, `frame ${f}: ${at(f)} for ${y[f]}`);
});
test('a trim has to be frames the clip has; it changes what’s worked out, and an item without one is as it was', () => {
  const dir = path.join(import.meta.dirname, '../items/aaa'), item = readItem(dir).item as ClipItem, wrong = (trim: unknown) => { const r = itemSchema.safeParse({ ...item, view: { ...item.view, trim } }); return r.success ? '' : problemsIn(r.error).join(); };
  assert.equal(wrong([3, 20]), ''); assert.match(wrong([20, 3]), /view\.trim: is \[first, last\]/); assert.match(wrong([3, 40]), /past the end of the clip/); assert.match(wrong([1.5, 3]), /view\.trim/);
  assert.equal(outlinesOf(item), JSON.parse(fs.readFileSync(path.join(dir, 'tracks.json'), 'utf8')).for); assert.notEqual(outlinesOf({ ...item, view: { ...item.view, trim: [3, 20] } }), outlinesOf(item));
  const still = { ...readItem(path.join(dir, '../xray-hip')).item } as any; assert.ok(!itemSchema.safeParse({ ...still, view: { trim: [0, 1] } }).success);
});
