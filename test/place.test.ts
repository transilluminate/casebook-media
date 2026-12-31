import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { steady } from '../draw/label.ts';
import { pictureSurface } from '../draw/picture.ts';
import { based, placesOf, type Keyed } from '../draw/place.ts';
import { outlinesOf } from '../format/store.ts';
import { itemSchema, problemsIn, type ClipItem } from '../format/schema.ts';
import { drawn } from '../format/tree.ts';

type P = [number, number];
const W = 200, H = 100, T = 10, blank = Array.from({ length: T }, () => [{ w: W, h: H, g: new Float32Array(0) }]), aaa = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../items/aaa/item.json'), 'utf8')) as ClipItem;
const at = (p: P, r: P, turn?: number) => ({ at: p, r, ...(turn && { turn }) }), oval = (keys: Keyed['keys'], moves: 'still' | 'whole' = 'still') => based({ id: 'o', shape: 'ellipse', moves, keys } as unknown as Keyed) as any;
const clip = { kind: 'clip', media: { file: 'x', sha256: '', width: W, height: H, frames: T, fps: 10 } } as any, on = (frame: number, places?: any) => pictureSurface(clip, [], frame, places && { paths: () => undefined, places: () => places });

test('an oval goes steadily from each place to the next, turning the short way, and round again if the clip does', () => {
  const s = oval({ 2: at([0.2, 0.2], [0.1, 0.1], 350), 6: at([0.6, 0.4], [0.2, 0.1], 10) }); assert.deepEqual(s.at, [0.2, 0.2]); assert.equal(s.turn, 350);
  const p = placesOf(blank, s, null, W, H) as any[]; assert.equal(p.length, T); assert.deepEqual(p[4], at([0.4, 0.3], [0.15, 0.1])); assert.deepEqual(p[0], s.keys[2]); assert.deepEqual(p[9], s.keys[6]);
  const q = placesOf(blank, s, { first: 2, last: 9, round: true }, W, H) as any[]; assert.deepEqual(q[8], at([0.4, 0.3], [0.15, 0.1])); assert.deepEqual(q[1], q[2]);
  const b = placesOf(blank, { id: 'b', shape: 'box', moves: 'still', from: [0, 0], to: [0.2, 0.2], keys: { 0: { from: [0, 0], to: [0.2, 0.2] }, 4: { from: [0.4, 0], to: [0.8, 0.4] } } } as any, null, W, H) as any[]; assert.deepEqual(b[2], { from: [0.2, 0], to: [0.5, 0.3] });
});
test('what’s drawn and dragged is the shape as it is on that frame, and only that frame’s place changes', () => {
  const s = oval({ 0: at([0.2, 0.5], [0.1, 0.1]), 8: at([0.6, 0.5], [0.1, 0.1]) }), p = placesOf(blank, s, null, W, H), d = on(4, p); assert.deepEqual(d.extent!(s), on(0).extent!({ id: 'o', shape: 'ellipse', at: [0.4, 0.5], r: [0.1, 0.1] }));
  const t = d.move(s, null, [20, 0]) as any; assert.deepEqual(Object.keys(t.keys), ['0', '4', '8']); assert.deepEqual(t.keys[4].at, [0.5, 0.5]); assert.deepEqual(t.at, [0.2, 0.5]); const early = on(0, p).move(s, null, [0, 10]) as any; assert.deepEqual(early.at, [0.2, 0.6]); assert.deepEqual(early.keys[8], s.keys[8]);
  const both = d.along!(s, [20, 0]) as any; assert.deepEqual([both.keys[0].at, both.keys[8].at, both.at], [[0.3, 0.5], [0.7, 0.5], [0.3, 0.5]]); assert.equal(Object.keys(both.keys).length, 2);
  // Words are the same size throughout.
  const words = { id: 't', shape: 'text', at: [0.5, 0.5], text: 'Ao', size: 0.1, moves: 'still', keys: { 0: { at: [0.5, 0.5] } } } as any, big = on(3).sized!(words, 2) as any; assert.equal(big.size, 0.2); assert.deepEqual(big.keys, { 0: { at: [0.5, 0.5] }, 3: { at: [0.5, 0.5] } });
});
test('any shape can be set going, stopped where it is, or made an outline that bends', () => {
  const d = on(3), e = { id: 'e', shape: 'ellipse', label: 'Aorta', at: [0.5, 0.5], r: [0.2, 0.2] } as any; assert.deepEqual(d.plays!(e), { does: 'stay', could: ['bend', 'whole', 'still', 'stay'] }); assert.deepEqual(d.plays!({ id: 'p', shape: 'point', at: [0, 0] }).could, ['whole', 'still', 'stay']);
  const going = d.playing!(e, 'still') as any; assert.deepEqual(going, { ...e, moves: 'still', keys: { 3: { at: [0.5, 0.5], r: [0.2, 0.2] } } }); assert.deepEqual(d.playing!(going, 'stay'), e);
  const bends = d.playing!(d.move(going, null, [0, 0]), 'bend') as any; assert.equal(bends.shape, 'outline'); assert.equal(bends.label, 'Aorta'); assert.equal(bends.keys[3].length, 10); assert.ok(!('at' in bends) && !('r' in bends)); for (const [x, y] of bends.keys[3]) assert.ok(Math.abs(Math.hypot((x - 0.5) / 0.2, (y - 0.5) / 0.2) - 1) < 1e-3);
  // Every place it's been put, with points that match up, whatever shape the box is by then.
  const box = d.pointed!({ id: 'b', shape: 'box', from: [0, 0], to: [0.5, 0.5], moves: 'still', keys: { 0: { from: [0, 0], to: [0.5, 0.5] }, 5: { from: [0, 0], to: [0.1, 1] } } } as any) as any; assert.equal(box.moves, 'still'); assert.equal(box.keys[0].length, box.keys[5].length); for (const [f, x, y] of [[0, 0.5, 0.5], [5, 0.1, 1]] as const) assert.ok(box.keys[f].some((q: P) => q[0] === x && q[1] === y));
  const area = { id: 'a', shape: 'area', points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]], smooth: true, hidden: [1] } as any, o = d.playing!(area, 'bend') as any; assert.deepEqual(o.keys, { 3: area.points }); assert.deepEqual(o.hidden, [1]); assert.deepEqual(d.playing!(o, 'stay'), area);
  const straight = d.playing!({ ...area, smooth: undefined, hidden: undefined }, 'whole') as any; assert.ok(straight.keys[3].length >= 8); for (const c of area.points) assert.ok(straight.keys[3].some((q: P) => q[0] === c[0] && q[1] === c[1]));
});
test('only on a clip, with somewhere to be and a way to get there, and first where it says it is', () => {
  const wrong = (s: object, item: object = aaa) => { const r = itemSchema.safeParse({ ...item, marks: [s] }); return r.success ? '' : problemsIn(r.error).join('; '); }, s = oval({ 2: at([0.2, 0.2], [0.1, 0.1]) });
  assert.equal(wrong(s), ''); assert.match(wrong({ ...s, at: [0.3, 0.3] }), /isn’t where it’s first put, on frame 2/); assert.match(wrong({ ...s, moves: undefined }), /still, or whole/); assert.match(wrong({ ...s, keys: {} }), /at least one frame/); assert.match(wrong(oval({ 900: s.keys[2] })), /after the clip ends/); assert.match(wrong({ ...s, moves: 'bend' }), /moves/);
  assert.match(wrong({ id: 'b', shape: 'box', from: [0, 0], to: [0.5, 0.5], moves: 'still', keys: { 0: { from: [0, 0], to: [0.5, 0.5] }, 1: { from: [0, 0], to: [0.5, 1.5] } } }), /keys\.1\.from/);
  const { frames: _, fps: _f, ...media } = aaa.media, { derived: _d, ...rest } = aaa; assert.match(wrong(s, { ...rest, view: undefined, kind: 'image', media }), /only for a clip/);
  // What's worked out for the rest still counts, if nothing like this is there.
  assert.equal(outlinesOf(aaa), JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../items/aaa/tracks.json'), 'utf8')).for); assert.notEqual(outlinesOf({ ...aaa, marks: [...aaa.marks, s] }), outlinesOf(aaa)); assert.equal(outlinesOf({ ...aaa, marks: [...aaa.marks, { id: 'p', shape: 'point', at: [0, 0] }] }), outlinesOf(aaa));
});
test('a number stays put if there’s somewhere always by the edge; if not it goes along smoothly; and never out of sight', () => {
  const ring = (x: number, y: number, rx: number, ry: number): P[] => Array.from({ length: 48 }, (_, i) => [x + rx * Math.cos((i * Math.PI) / 24), y + ry * Math.sin((i * Math.PI) / 24)]), view = [0, 0, 400, 300], far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const squashed = Array.from({ length: T }, (_, f) => ring(200, 150, f % 2 ? 60 : 75, f % 2 ? 60 : 48)), still = steady(squashed, [0, T - 1], true, view, 400); for (let f = 0; f < T; f++) { assert.deepEqual(still(f), still(0)); assert.ok(Math.min(...squashed[f]!.map((q) => far(q, still(0)))) <= 10); }
  const swung = Array.from({ length: T }, (_, f) => ring(200 + 100 * Math.sin((2 * Math.PI * f) / T), 150, 20, 20)), goes = steady(swung, [0, T - 1], true, view, 400), hops = Array.from({ length: T }, (_, f) => far(goes(f), goes((f + 1) % T))); assert.ok(Math.max(...hops) < 65 && Math.max(...hops) > 5);
  const high = Array.from({ length: T }, () => ring(200, 20, 60, 60)); assert.ok(steady(high, [0, T - 1], false, view, 400)(0)[1] > 12); assert.deepEqual(steady(high, [0, T - 1], false, view, 400)(0), steady(high, [0, T - 1], false, view, 400)(5));
});
test('a point is a pin with its tip on the spot; it leans in from an edge, and whichever way, it’s the same on every frame', () => {
  const s = { id: 'p', shape: 'point', label: 'Spot', at: [0.2, 0.5], moves: 'still', keys: { 0: { at: [0.2, 0.5] }, 9: { at: [0.98, 0.5] } } } as any, places = placesOf(blank, s, null, W, H), look = { u: 1, chosen: new Set<string>() }, svg = (frame: number, shape = s) => pictureSurface(clip, drawn([shape]) as any, frame, { paths: () => undefined, places: () => places }).marks(look), head = (t: string) => Number(/class="badge"><circle cx="([\d.]+)"/.exec(t)![1]);
  for (const [f, w] of places.entries()) assert.ok(head(svg(f)) < (w as any).at[0] * W); assert.ok(head(svg(0, { id: 'p', shape: 'point', label: 'Spot', at: [0.2, 0.5] })) > 40); assert.match(svg(0), /translate\(40 50\)/); assert.doesNotMatch(svg(0, { id: 'p', shape: 'point', at: [0.2, 0.5] }), /class="badge"/);
});
test('it’s drawn only on the frames it’s there for, and a faint copy of it says so quietly', () => {
  const s = { id: 'o', shape: 'ellipse', at: [0.5, 0.5], r: [0.1, 0.1], frames: [3, 6] } as any, seen = (f: number) => pictureSurface(clip, drawn([s]), f).marks({ u: 1, fit: 1, chosen: new Set(), held: null, grip: null, lit: null, points: false } as any).includes('data-id="o"'); assert.deepEqual([2, 3, 6, 7].map(seen), [false, true, true, false]);
  const ghost = pictureSurface(clip, drawn([s]), 4).faded!([{ id: 'o', shape: s }], 1, 1); assert.match(ghost, /opacity/); assert.doesNotMatch(ghost, /data-id/);
});
test('a number goes by where its shape is while it’s there, not where it’d be the rest of the time', () => {
  const run = Array.from({ length: T }, (_, f): P[] => Array.from({ length: 40 }, (_, i) => { const t = (i * Math.PI) / 20, x = f < 6 ? 40 : 150; return [x + 12 * Math.cos(t), 50 + 12 * Math.sin(t)]; })), on = { shape: 'outline', closed: true, moves: 'still', keys: { 0: [[0.1, 0.4], [0.3, 0.4], [0.3, 0.6], [0.1, 0.6]] } };
  const badge = (frames?: [number, number]) => { const s = { id: 'a', label: 'A', ...on, ...(frames && { frames }) } as any, svg = pictureSurface(clip, drawn([s]), 8, { paths: () => run, places: () => undefined } as any).marks({ u: 1, fit: 1, chosen: new Set() } as any); return Number(/class="badge[^>]*>\s*<circle cx="([\d.]+)"/.exec(svg)?.[1] ?? NaN); };
  assert.ok(Math.abs(badge([6, 9]) - 150) < 16, `${badge([6, 9])}`); 
});
