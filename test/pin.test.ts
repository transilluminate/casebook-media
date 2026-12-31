import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GifReader, GifWriter } from 'omggif';
import { decode, encode } from '../draw/gif.js';
import { pictureSurface } from '../draw/picture.ts';
import { HEAD } from '../draw/svg.ts';
import type { ImageItem } from '../format/schema.ts';

const W = 600, H = 400, item = { kind: 'image', media: { file: 'image.png', sha256: '0'.repeat(64), width: W, height: H } } as unknown as Pick<ImageItem, 'kind' | 'media'>, at = (x: number, y: number) => [x / W, y / H] as [number, number];
const spot = (x: number, y: number, more = {}) => ({ id: 'p', shape: 'point' as const, at: at(x, y), ...more });
const surface = (...marks: any[]) => pictureSurface(item as any, marks.map((shape, n) => ({ id: shape.id, n, shape, label: 'x' })) as any, 0);
/** The middle of a pin's head. */
const head = (s: any): [number, number] => { const a = (surface(s).facing!(s)! * Math.PI) / 180; return [s.at[0] * W + HEAD * Math.sin(a), s.at[1] * H - HEAD * Math.cos(a)]; };

test('a pin’s tip goes where it’s dragged, and its head swings round it, or is drawn along behind', () => {
  const s = spot(300, 200), f = surface(s), was = head(s); assert.equal(f.facing!(s), 45); const grip = f.grips(s)[0]!; assert.deepEqual([grip.id, ...grip.at], ['tip', 300, 200]);
  // Round to the other side of its head, which stays put.
  const over = f.move(s, grip.id, [2 * (was[0] - 300), 2 * (was[1] - 200)], { fit: 1 }) as any; assert.equal(over.lean, 225); assert.ok(Math.hypot(head(over)[0] - was[0], head(over)[1] - was[1]) < 0.2);
  // A long way off, it points at where it's come from.
  const far = f.move(s, grip.id, [0, 150], { fit: 1 }) as any; assert.deepEqual(far.at, at(300, 350)); assert.ok(far.lean < 10); const even = f.move(s, grip.id, [40, 2], { fit: 1, even: true }) as any; assert.equal(even.lean % 45, 0); assert.deepEqual(even.at.map((v: number, i: number) => Math.round(v * [W, H][i]!)), [340, 202]);
  // Moved as it is, it keeps its way round; and it can be turned by a number.
  assert.equal((f.move({ ...s, lean: 120 }, null, [10, 10]) as any).lean, 120); assert.equal((f.turned!(s, 30) as any).lean, 75); assert.equal((f.turned!({ ...s, lean: 350 }, 20) as any).lean, 10);
});
test('a pin nobody’s turned goes wherever there’s room, and one that’s been turned stays as it was put', () => {
  const way = (x: number, y: number, more = {}) => { const s = spot(x, y, more); return surface(s).facing!(s); };
  assert.deepEqual([way(300, 200), way(590, 200), way(300, 5), way(590, 5)], [45, 315, 135, 225]); assert.equal(way(590, 5, { lean: 45 }), 45);
});
test('numbers and arrows are as big beside the picture however close it is; edges by less; what’s taken hold of, not at all', () => {
  const badge = (u: number, fit?: number) => { const s = { id: 'p', shape: 'box' as const, from: at(100, 100), to: at(300, 200) }, m = surface(s).marks({ u, ...(fit && { fit }), chosen: new Set(['p']), held: 'p', grip: null, lit: null } as any); return { r: +m.match(/class="badge"[^]*?<circle[^>]* r="([\d.]+)"/)![1]!, line: Math.max(...[...m.matchAll(/stroke="(?!transparent)[^"]*" stroke-width="([\d.]+)" stroke-linejoin/g)].map((x) => +x[1]!)), grip: +m.match(/class="grip"[^>]*><circle[^>]* r="([\d.]+)"/)![1]! }; };
  const one = badge(1, 1), four = badge(0.25, 1), half = badge(2, 1);
  assert.equal(four.r, one.r); assert.equal(half.r, one.r); assert.ok(Math.abs(four.line / one.line - 0.5) < 0.02, 'twice as thick on the screen, at four times the size'); assert.ok(Math.abs(half.line / one.line - 1) < 0.02); assert.ok(Math.abs(four.grip / one.grip - 0.25) < 0.01); assert.ok(Math.abs(half.grip / one.grip - 2) < 0.01);
});
test('a clip taken apart and put back is the same to the pixel and the hundredth of a second; with too many colours, near enough', () => {
  const w = 40, h = 30, frame = (of: (i: number) => [number, number, number]) => Uint8ClampedArray.from(Array.from({ length: w * h }, (_, i) => [...of(i), 255]).flat());
  const given = { w, h, frames: [frame((i) => [i % 256, 10, 20]), frame((i) => [i % 7, i % 5, 200]), frame(() => [1, 2, 3])], delays: [4, 11, 7] }, back = decode(GifReader as never, encode(GifWriter as never, given));
  assert.deepEqual(back.delays, given.delays); given.frames.forEach((f, i) => assert.deepEqual(back.frames[i], f));
  const many = frame((i) => [i % 256, (i * 7) % 256, (i * 13) % 256]), near = decode(GifReader as never, encode(GifWriter as never, { w, h, frames: [many], delays: [5] })).frames[0]!; assert.ok(Math.max(...many.map((v, i) => Math.abs(v - near[i]!))) < 128);
});
