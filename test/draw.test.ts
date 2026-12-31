import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { eased, edged, handlesAt } from '../draw/bend.ts';
import { covers, shared, sizeOf } from '../draw/combine.ts';
import { pictureSurface } from '../draw/picture.ts';
import { layoutsOf, pageOf, placeAt, signalSurface, xOf, yOf, beatsIn, beatsNotT, inDip, pointsDown } from '../draw/signal.ts';
import { ON_PAPER, ON_SCAN } from '../draw/svg.ts';
import { itemSchema, type Signal, type SignalItem } from '../format/schema.ts';
import { readItem } from '../format/store.ts';
import { drawn } from '../format/tree.ts';

const dir = path.join(import.meta.dirname, '../items/ecg-af-fast'), ecg = readItem(dir).item as SignalItem, signal = JSON.parse(fs.readFileSync(path.join(dir, 'signal.json'), 'utf8')) as Signal;
const [twelve, strip] = layoutsOf(ecg.media.leads).map((l) => l.layout) as [any, any], on = (l: any) => signalSurface(ecg.media, drawn<any>(ecg.marks), signal, l);

test('a place on the page is a lead, a time and a voltage, both ways', () => {
  const p = pageOf(signal, 10, twelve);
  for (const c of p.cells) { const t = c.from + 1, at = placeAt(p, xOf(c, t), yOf(c, 0.4)); assert.equal(at.cell, c); assert.ok(Math.abs(at.t - t) < 1e-9 && Math.abs(at.mv - 0.4) < 1e-9); }
  assert.equal(p.cells.length, 13); assert.equal(new Set(p.cells.map((c) => c.lead)).size, 12);
});
test('what’s drawn for every item is well formed enough to stand alone as a picture, not only inside a page', () => {
  const items = path.join(dir, '..'); let tags = 0;
  // One with a piece cut out of it, in case no item has one.
  const cut = { id: 'w', shape: 'group', combined: true, children: [{ id: 'a', shape: 'box', from: [0.2, 0.2], to: [0.8, 0.8] }, { id: 'b', op: 'cut', shape: 'box', from: [0.4, 0.4], to: [0.6, 0.6] }] } as any; for (const [tag] of still([cut]).marks({ u: 1, chosen: new Set(['w', 'a', 'b']) } as any).matchAll(/<[^>]*>/g)) assert.doesNotMatch(tag.replace(/"[^"]*"/g, ''), /\s[\w:-]+(?=[\s>\/])(?!=)/, tag);
  for (const id of fs.readdirSync(items)) { const { item } = readItem(path.join(items, id)); if (!item) continue; const s = item.kind === 'signal' ? on(twelve) : pictureSurface(item as any, drawn<any>(item.marks), 0); for (const chosen of [new Set<string>(), new Set(drawn<any>(item.marks as any).map((m) => m.id))]) for (const [tag] of s.marks({ u: 1, chosen } as any).matchAll(/<[^>]*>/g)) { tags++; assert.match(tag, /^<\/?[\w:-]+(\s+[\w:-]+="[^"<]*")*\s*\/?>$/, id); const names = [...tag.matchAll(/\s([\w:-]+)="/g)].map((m) => m[1]); assert.equal(new Set(names).size, names.length, tag); } }
  assert.ok(tags > 100);
});
test('a box drawn on the 12-lead is the same box on the strip', () => {
  const s = on(twelve), c = s.page.cells[12]!, box = s.make('box', [[xOf(c, 3), yOf(c, 0.3)], [xOf(c, 4.5), yOf(c, -0.3)]], 0.2)!;
  assert.deepEqual(box, { id: '', shape: 'box', lead: 'II', from: 3, to: 4.5, mv: [-0.3, 0.3] });
  const g = on(strip).grips(box), t = on(strip).page; assert.ok(Math.abs(placeAt(t, ...g.find((x) => x.id === 'w')!.at).t - 3) < 1e-6);
});
test('edges move alone, stop at each other and at the ends, and the whole moves without changing size', () => {
  const s = on(strip), b = { id: 'b', shape: 'box' as const, lead: 'II', from: 3.58, to: 3.88, mv: [-0.3, 0.3] as [number, number] };
  assert.deepEqual(s.move(b, 'e', [25, 0]), { ...b, to: 4.88 });
  assert.equal((s.move(b, 'w', [250, 0]) as any).from, 3.84); assert.equal((s.move(b, 'e', [2500, 0]) as any).to, 10);
  const m = s.move(b, null, [-1000, 0]) as any; assert.equal(m.from, 0); assert.ok(Math.abs(m.to - 0.3) < 1e-9);
  const v = on(twelve), c = v.page.cells, up = v.move({ ...b, from: 1, to: 1.5 }, null, [0, c[0]!.zero - c[12]!.zero]) as any; assert.equal(up.lead, 'I'); assert.deepEqual(up.mv, [-0.3, 0.3]);
});
test('it says when the 12-lead would not show a mark', () => { const s = on(twelve); assert.match(s.warn!({ id: 'b', shape: 'box', lead: 'V1', from: 1, to: 2 }), /5\.00 to 7\.50/); assert.equal(s.warn!({ id: 'b', shape: 'box', lead: 'V1', from: 5, to: 6 }), ''); assert.equal(s.warn!({ id: 'b', shape: 'arrow', lead: 'II', at: 9 }), ''); });

const clip = { kind: 'clip' as const, media: { file: 'x.gif', sha256: '', width: 200, height: 100, frames: 10, fps: 10 }, view: undefined };
const outline = { id: 'o', shape: 'outline' as const, closed: true, moves: 'bend' as const, hidden: [1, 4], keys: { 0: [[0.2, 0.2], [0.8, 0.2], [0.9, 0.5], [0.8, 0.8], [0.2, 0.8]] as [number, number][], 5: [[0.3, 0.2], [0.9, 0.2], [1, 0.5], [0.9, 0.8], [0.3, 0.8]] as [number, number][] } };
test('moving an outline on a new frame sets it by hand there, and nowhere else', () => {
  const s = pictureSurface(clip, [], 3).move(outline, '2', [-10, 0]) as typeof outline;
  assert.deepEqual(Object.keys(s.keys), ['0', '3', '5']); assert.deepEqual(s.keys[0], outline.keys[0]); assert.deepEqual(s.keys[5], outline.keys[5]);
});
test('points are added and taken away on every frame set by hand, and hidden ones stay hidden', () => {
  const s = pictureSurface(clip, [], 0), more = s.addPoint!(outline, [100, 17], 1) as typeof outline; assert.ok(more);
  assert.deepEqual(Object.values(more.keys).map((k) => k.length), [6, 6]); assert.deepEqual(more.hidden, [2, 5]);
  const less = s.dropPoint!(outline, '1') as typeof outline; assert.deepEqual(Object.values(less.keys).map((k) => k.length), [4, 4]); assert.deepEqual(less.hidden, [3]);
});

const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
test('every mark colour stands out from what is behind it, and from its own number', () => {
  for (const c of Object.values(ON_PAPER)) { assert.ok(contrast(c, '#fffaf6') >= 4.5, c); assert.ok(contrast(c, '#ffffff') >= 4.5, c); }
  for (const c of Object.values(ON_SCAN)) { assert.ok(contrast(c, '#000000') >= 4.5, c); assert.ok(contrast(c, '#1d1b18') >= 4.5, c); }
});
test('one beat of many moves, goes or is added on its own, and the rest stay put', () => {
  const s = on(strip), b = { id: 'b', shape: 'beats' as const, lead: 'II', from: 0, to: 10 }, g = s.grips(b).filter((x) => x.id.startsWith('b')), times = (x: any) => x.times as number[]; assert.equal(g.length, 18);
  const m = s.move(b, 'b3', [2.5, 0]), t = times(m), was = times(s.move(b, 'b3', [0, 0])); assert.ok(Math.abs(t[3]! - was[3]! - 0.1) < 0.002); assert.deepEqual(t.filter((_, i) => i !== 3), was.filter((_, i) => i !== 3));
  assert.ok(times(s.move(b, 'b3', [500, 0]))[3]! < was[4]!, 'never past the next'); assert.equal(times(s.dropPoint!(m, 'b3')).length, 17);
  const gap = (was[5]! + was[6]!) / 2, more = s.addPoint!(b, [xOf(s.page.cells[0]!, gap), 10], 0.2); assert.equal(times(more).length, 19); assert.ok(Math.abs(times(more)[6]! - gap) < 0.082);
  // Its end is moved in, or all of it along: beats put right by hand stay as they are. On another lead, they're other beats.
  const cut = s.move(m, 'e', [-125, 0]); assert.deepEqual(times(cut), t.filter((x) => x <= 5)); assert.ok(times(s.move(cut, null, [10, 0])).includes(t[3]!)); const v = on(twelve), c = v.page.cells; assert.equal(times(v.move(cut, null, [0, c[0]!.zero - c[12]!.zero])), undefined);
  // A 12-lead has lead II twice, so either can be taken hold of.
  assert.ok(on(twelve).grips(b).filter((x) => x.id === 'b0').length === 2);
});
const still = (nodes: any[] = []) => pictureSurface({ kind: 'image', media: { file: 'x', sha256: '', width: 1000, height: 500 } } as any, drawn(nodes) as any), round = (x: number, y: number, r: number) => Array.from({ length: 10 }, (_, i): [number, number] => [x + r * Math.cos((i * Math.PI) / 5), y + 2 * r * Math.sin((i * Math.PI) / 5)].map((v) => Math.round(v * 1e4) / 1e4) as [number, number]);
test('a combined shape: drawn as one, moved as one, and each part moved by itself', () => {
  const p = still(), cut = { id: 'c', op: 'cut' as const, shape: 'area' as const, points: round(0.5, 0.5, 0.05), smooth: true }, whole = { id: 'w', label: 'A', fill: true, shape: 'group' as const, combined: true as const, children: [{ id: 'a', shape: 'area' as const, points: round(0.5, 0.5, 0.2), smooth: true }, cut] };
  const over = (n: any) => Math.round(shared(n, whole as any, 2) * 100) / 100; assert.equal(shared(cut as any, whole.children[0] as any, 2) > 0.999, true); assert.equal(over({ ...cut, points: round(0.5, 0.5, 0.03) }), 0, 'already gone'); assert.equal(over({ ...cut, points: round(0.62, 0.5, 0.03) }), 1); assert.equal(over({ ...cut, points: round(0.9, 0.2, 0.05) }), 0);
  const m = p.move(whole as any, null, [100, 0]) as any; assert.ok(Math.abs(m.children[1].points[0][0] - 0.65) < 1e-6 && Math.abs(m.children[0].points[0][0] - 0.8) < 1e-6); let s: any = cut; for (let i = 0; i < 7; i++) s = p.dropPoint!(s, '0'); assert.equal(s.points.length, 3); assert.equal(p.dropPoint!(s, '0'), null);
  // Its parts show only while it's being worked on.
  const at = (chosen: string[], held: string | null) => still([whole]).marks({ u: 1, chosen: new Set(chosen), held }), svg = at([], null); assert.equal(svg.match(/data-id/g)!.length, 1); assert.doesNotMatch(svg, /data-part/); assert.equal(at(['w'], 'w').match(/data-part/g)!.length, 2); assert.equal(at(['c'], 'c').match(/class="grip/g)!.length, 9); assert.equal(svg.match(/class="badge"/g)!.length, 1);
});
test('a line’s bends: each point has two handles, in line till one’s set free; a corner has none; the wobble comes out without it shrinking', () => {
  const p = still(), a = { id: 'a', shape: 'area' as const, points: round(0.5, 0.5, 0.2), smooth: true }; assert.equal(p.grips(a, { points: true }).length, 10); assert.deepEqual(p.grips(a, { u: 1 }).map((g) => g.id), ['w', 'e', 'n', 's', 'nw', 'ne', 'sw', 'se', 'turn']); assert.deepEqual(p.grips(a, { grip: '3', points: true }).map((x) => x.id).filter((x) => x.startsWith('3')), ['3', '3<', '3>']);
  const pulled = p.move(a, '3>', [20, 0]) as any, h = pulled.handles['3']; assert.ok(Math.abs(h[0] * 1000 * (h[3] * 500) - h[1] * 500 * (h[2] * 1000)) < 1, 'still in line'); const free = (p.move(a, '3>', [20, 0], { free: true }) as any).handles['3'], was = handlesAt(a, 3, true); assert.ok(Math.abs(free[0] - was[0]) < 1e-4 && Math.abs(free[1] - was[1]) < 1e-4);
  assert.equal(p.corner!(a, '3'), false); const c = p.turn!(a, '3', true) as any; assert.deepEqual(c.handles, { 3: [0, 0, 0, 0] }); assert.equal(p.corner!(c, '3'), true); assert.equal((p.turn!(c, '3', false) as any).handles, undefined); assert.deepEqual(Object.keys((p.dropPoint!(c, '1') as any).handles), ['2']);
  const straight = { id: 's', shape: 'line' as const, points: [[0.1, 0.1], [0.5, 0.5], [0.9, 0.1]] as [number, number][] }; assert.equal(p.corner!(straight, '0'), null, 'an end isn’t one'); assert.equal(p.corner!(straight, '1'), true); const s = p.turn!(straight, '1', false) as any; assert.equal(p.corner!(s, '1'), false); assert.equal(p.corner!(p.turn!(s, '1', true), '1'), true); assert.deepEqual(edged(edged(straight, true), false), straight);
  const shaky = { points: Array.from({ length: 24 }, (_, i): [number, number] => { const r = 0.3 + (i % 2 ? 0.015 : -0.015), t = (i * Math.PI) / 12; return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)]; }), smooth: true }, off = (q: [number, number][]) => { const r = q.map(([x, y]) => Math.hypot(x - 0.5, y - 0.5)), m = r.reduce((x, y) => x + y) / r.length; return [m, Math.max(...r.map((x) => Math.abs(x - m)))] as const; }, [size, wobble] = off(eased(shaky, true).points); assert.ok(wobble < 0.005 && Math.abs(size - 0.3) < 0.006, `${size} ${wobble}`);
});
test('a click on a lead takes the beats of all of it on show; what it would take is shown first', () => {
  const s = on(twelve), v4 = s.page.cells.find((c) => c.lead === 'V4')!, at: [number, number] = [xOf(v4, 8.6), v4.zero]; assert.deepEqual(s.make('beats', [at], 0.2), { id: '', shape: 'beats', lead: 'V4', from: 7.5, to: 10 });
  assert.equal(s.preview!('box', at, 0.2), ''); assert.doesNotMatch(s.preview!('beats', null, 0.2), /<rect/); assert.match(s.preview!('beats', at, 0.2), /<rect/);
});
test('a mark is drawn in the look set for it, and without a number if nothing names it', () => {
  const at = (x: number) => ({ shape: 'box' as const, from: [x, 0.1] as [number, number], to: [x + 0.1, 0.2] as [number, number] }), svg = pictureSurface({ kind: 'image', media: { file: 'x', sha256: '', width: 1000, height: 500 } } as any, drawn<any>([{ id: 'g', label: 'Both', shape: 'group', colour: 'purple', line: 'dashed', children: [{ id: 'a', ...at(0.1) }, { id: 'b', colour: 'green', fill: true, ...at(0.3) }] }, { id: 'c', ...at(0.6) }])).marks({ u: 1, chosen: new Set() }), one = (id: string) => svg.split('<g data-id=').find((x) => x.startsWith(`"${id}"`))!;
  assert.match(one('a'), new RegExp(ON_SCAN.purple)); assert.match(one('a'), /stroke-dasharray/); assert.match(one('a'), />1<\/text>/); assert.match(one('b'), new RegExp(`fill="${ON_SCAN.green}" fill-opacity=".3"`)); assert.match(one('b'), /stroke-dasharray/); assert.match(one('c'), new RegExp(ON_SCAN.plain)); assert.doesNotMatch(one('c'), /<text|stroke-dasharray/);
});

type XY = [number, number];
const near = (a: readonly number[], b: readonly number[], by = 0.3) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < by, `${a} is not ${b}`));
/** The corners of what's drawn, in pixels. */
const edge = (s: any) => covers(s, 2)[0]![0]!.map(([x, y]): XY => [x * 1000, y * 500]);
test('turned: a box keeps its size and its middle on a picture that isn’t square, is resized along its own sides, and comes back round to a plain box', () => {
  const p = still(), box = { id: 'b', shape: 'box' as const, from: [0.4, 0.4] as XY, to: [0.6, 0.6] as XY }, up = p.turned!(box, 90) as any; assert.equal(up.turn, 90); assert.deepEqual([up.from, up.to], [box.from, box.to]);
  // 200 by 100, on its side.
  const e = edge(up); near([Math.min(...e.map((q) => q[0])), Math.max(...e.map((q) => q[0])), Math.min(...e.map((q) => q[1])), Math.max(...e.map((q) => q[1]))], [450, 550, 150, 350]);
  // What was its right edge is now at the bottom: pulled down, the top stays put.
  const long = p.move(up, 'e', [0, 50]) as any, l = edge(long).map((q) => q[1]); near([Math.min(...l), Math.max(...l)], [150, 400]); const grip = p.grips(up, { u: 1 }); near(grip.find((g) => g.id === 'e')!.at, [500, 350]); assert.equal(grip.find((g) => g.id === 'e')!.way, 90);
  assert.deepEqual(p.turned!(up, 270), box); assert.equal((p.turned!(p.turned!(box, 30), -45) as any).turn, 345); assert.equal((p.flipped!(p.turned!(box, 30), true) as any).turn, 330);
  // Off its middle, all goes round one spot.
  const far = p.turned!(box, 180, [400, 250]) as any; near(edge(far)[0]!, [400, 300]);
  // Its unturned corners may be off the picture, and that can be kept; a plain box's can't.
  const tall = p.turned!({ ...box, from: [0, 0.4], to: [0.6, 0.6] }, 90) as any, by = p.move(tall, null, [-280, 0]) as any; assert.ok(by.from[0] < 0); const item = (m: any) => itemSchema.safeParse({ ...JSON.parse(fs.readFileSync('items/ct-subdural/item.json', 'utf8')), marks: [m] }).success; assert.ok(item(by)); assert.ok(!item({ ...by, turn: undefined })); assert.ok(!item({ ...by, turn: 360 }));
});
test('any shape is sized, turned and flipped the same way: curves keep their bends, one of several parts keeps its place, and nothing’s squashed at an edge', () => {
  const p = still(), a = { id: 'a', shape: 'area' as const, points: round(0.5, 0.5, 0.1), smooth: true, handles: { 2: [0.01, 0, 0.03, 0.02] as [number, number, number, number] } }, turn = p.turned!(a, 90) as any; assert.deepEqual(turn.handles[2].map((v: number) => Math.round(v * 1e4) / 1e4), [0, 0.02, -0.01, 0.06]);
  const back = p.turned!(turn, -90) as any; back.points.forEach((q: XY, i: number) => near(q, a.points[i]!, 2e-3)); near(back.handles[2], a.handles[2], 1e-4);
  const [x0, y0, x1, y1] = p.extent!(a), wide = p.extent!(p.move(a, 'e', [x1 - x0, 0])); near(wide, [x0, y0, x1 + x1 - x0, y1], 1); const even = p.extent!(p.move(a, 'se', [x1 - x0, 0], { even: true })); const k = (500 - y0) / (y1 - y0); near(even, [x0, y0, x0 + k * (x1 - x0), 500], 1); assert.ok(k > 1.5 && k < 2, 'as far as there’s room, in proportion');
  // Carried off the edge, it stops there in one piece.
  const off = p.extent!(p.move(a, null, [5000, 0])); near([off[2] - off[0], off[3] - off[1]], [x1 - x0, y1 - y0], 1);
  const whole = { id: 'w', shape: 'group' as const, combined: true as const, children: [{ id: 'q', shape: 'box' as const, from: [0.4, 0.4] as XY, to: [0.6, 0.6] as XY }, { id: 'r', op: 'cut' as const, shape: 'ellipse' as const, at: [0.6, 0.5] as XY, r: [0.05, 0.1] as XY }] }, size = (s: any) => covers(s, 2).reduce((t, [out, ...h]) => t + sizeOf(out!) - h.reduce((n, k) => n + sizeOf(k), 0), 0), was = size(whole);
  for (const s of [p.turned!(whole as any, 40), p.flipped!(whole as any, true), p.flipped!(p.turned!(whole as any, 40), false)]) assert.ok(Math.abs(size(s) / was - 1) < 0.01, `${size(s)} ${was}`); assert.ok(Math.abs(size(p.move(whole as any, 'nw', [-100, -50])) / was - 2.25) < 0.05); assert.deepEqual(p.grips(whole as any).map((g) => g.id), ['nw', 'ne', 'sw', 'se']);
});
test('a box or an oval made into points covers what it did, turned or not, and keeps its label', () => {
  const p = still(), box = { id: 'b', label: 'B', shape: 'box' as const, from: [0.4, 0.4] as XY, to: [0.6, 0.6] as XY, turn: 30 }, oval = { id: 'o', shape: 'ellipse' as const, at: [0.5, 0.5] as XY, r: [0.1, 0.1] as XY, turn: 20 };
  for (const [s, n] of [[box, 4], [oval, 4]] as const) { const a = p.pointed!(s as any) as any; assert.equal(a.shape, 'area'); assert.equal(a.points.length, n); assert.ok(!('turn' in a) && !('from' in a) && !('r' in a)); assert.ok(shared(a, s as any, 2) > 0.99 && shared(s as any, a, 2) > 0.99); } assert.equal((p.pointed!(box as any) as any).label, 'B');
  // The bottom splayed out, which a box can't do.
  const a = p.pointed!({ ...box, turn: undefined } as any) as any, wide = p.move(p.move(a, '2', [50, 0]), '3', [-50, 0]) as any; assert.deepEqual(wide.points, [[0.4, 0.4], [0.6, 0.4], [0.65, 0.6], [0.35, 0.6]]);
  assert.equal(p.pointed!({ id: 'l', shape: 'line', points: [[0, 0], [1, 1]] } as any), null);
});
const plate = { kind: 'image' as const, media: { file: 'x.png', sha256: '', width: 400, height: 200 }, view: undefined }, close = (a: number, b: number, by = 0.6) => assert.ok(Math.abs(a - b) < by, `${a} isn’t ${b}`);
test('an arrow is a line with a head: drawn from its tail, numbered there, and one, both or neither end can point', () => {
  const s = pictureSurface(plate, []), a: any = s.make('pointer', [[40, 100], [240, 100]], 1); assert.deepEqual({ ...a }, { id: '', shape: 'line', heads: 'end', points: [[0.1, 0.5], [0.6, 0.5]] }); assert.equal(s.make('pointer', [[40, 100], [45, 100]], 1), null); assert.equal(s.say(a), 'Arrow'); assert.equal(s.grips(a).length, 2);
  const svg = (shape: any, label?: string) => pictureSurface(plate, drawn([{ ...shape, id: 'a', ...(label && { label }) }])).marks({ u: 1, chosen: new Set() }), tips = (t: string) => t.match(/fill="#ffffff" stroke="#ffffff"/g)?.length ?? 0;
  assert.equal(tips(svg(a)), 1); assert.match(svg(a), /d="M240 100L225 /); assert.match(svg({ ...a, heads: 'start' }), /d="M40 100L55 /); assert.match(svg({ ...a, heads: 'both' }), /M40 100L55 .*ZM240 100L225 /); const { heads: _, ...bare } = a; assert.equal(tips(svg(bare)), 0);
  // The line itself stops short of the tip, and its number's behind the tail, not on what it points at.
  assert.match(svg(a), /d="M40 100L229\.5 100"/); assert.match(svg(a, 'Clot'), /<circle cx="23" cy="100"/); assert.equal((pictureSurface({ ...plate, kind: 'clip', media: { ...plate.media, frames: 5, fps: 5 } }, [], 2).make('pointer', [[40, 100], [240, 100]], 1) as any).moves, 'still');
});
test('text keeps its place and its size on the picture; it’s sized in proportion, turned, never mirrored, and kept on the picture', () => {
  const s = pictureSurface(plate, []), t = { ...(s.make('text', [[200, 100]], 1) as any), id: 't', text: 'RV <big>\n& thin' }; assert.deepEqual(t.at, [0.5, 0.5]); assert.equal(s.say(t), 'RV <big> & thin'); assert.equal(s.pointed!(t), null);
  const [x0, y0, x1, y1] = s.extent!(t), size = t.size * 200; close(y1 - y0, 2 * 1.2 * size, 0.1); close((x0 + x1) / 2, 200); assert.ok(x1 - x0 > 3 * size && x1 - x0 < 6 * size); assert.deepEqual(s.grips(t).map((g) => g.id), ['nw', 'ne', 'sw', 'se']);
  const big = s.move(t, 'se', [x1 - x0, 0]) as any, [a, b, c, d] = s.extent!(big); close(big.size / t.size, 2, 0.01); close(a, x0); close(b, y0); close(c - a, 2 * (x1 - x0)); close(d - b, 2 * (y1 - y0));
  assert.equal((s.turned!(t, 30) as any).turn, 30); assert.equal((s.flipped!(s.turned!(t, 30), true) as any).turn, 330); const off = s.extent!(s.move(t, null, [500, 500])); close(off[2], 400); close(off[3], 200);
  const svg = pictureSurface(plate, drawn([t])).marks({ u: 1, chosen: new Set() }); assert.match(svg, /RV &#60;big&#62;<\/tspan>/); assert.match(svg, /&#38; thin/); assert.doesNotMatch(svg, /class="badge"/);
  // In a label with something else to carry the number, it hasn't one of its own.
  const both = pictureSurface(plate, drawn([{ id: 'g', shape: 'group', label: 'Clot', children: [t, { id: 'p', shape: 'point', at: [0.1, 0.1] }] }])).marks({ u: 1, chosen: new Set() }); assert.equal(both.match(/class="badge"/g)!.length, 1);
});
test('T waves as tall as the beats aren’t counted, and only beats someone has corrected are written down', () => {
  // Every 1.5 s: a beat down, then 300 ms later a T wave up, as tall and as sharp.
  const bump = (t: number, at: number) => Math.exp(-(((t - at) / 0.03) ** 2)), v = Array.from({ length: 2500 }, (_, i) => Math.round([0.5, 2, 3.5, 5, 6.5, 8, 9.5].reduce((s, b) => s - 900 * bump(i / 250, b) + 950 * bump(i / 250, b + 0.3), 0)));
  assert.equal(beatsIn(v, 250, 0, 10).length, 14); assert.deepEqual(beatsNotT(v, 250, 0, 10), [0.5, 2, 3.5, 5, 6.5, 8, 9.5]);
  const media = { file: 's.json', sha256: '', rate: 250, seconds: 10, leads: ['II'] }, s = signalSurface(media, [], { rate: 250, leads: { II: v } }, { kind: 'rows', leads: ['II'] }), made = s.make('beats', [[100, s.page.cells[0]!.zero]], 0.2) as any; assert.equal(made.times, undefined); assert.equal(s.say(made), '7 beats, II, 0.00 to 10.00 s'); assert.equal(s.again!(made), null); assert.equal(s.again!({ ...made, times: beatsNotT(v, 250, 0, 10) }), null); assert.deepEqual(s.again!({ ...made, times: [0.5, 2] }), made);
  // One early beat among many isn't a T wave.
  const w = v.map((_, i) => Math.round([1, 2, 3, 4, 5, 6].reduce((x, b) => x + 900 * bump(i / 250, b), -900 * bump(i / 250, 3.35)))); assert.equal(beatsNotT(w, 250, 0, 10).length, beatsIn(w, 250, 0, 10).length);
});
test('an arrow goes under a dip and over anything else, and a row of beats that go both ways keeps its arrows on top', () => {
  const bump = (t: number, at: number, wide = 0.03) => Math.exp(-(((t - at) / wide) ** 2)), of = (f: (t: number) => number) => Array.from({ length: 500 }, (_, i) => Math.round(f(i / 250)));
  const down = of((t) => -900 * bump(t, 1, 0.05)), up = of((t) => 100 * bump(t, 1)), both = of((t) => 600 * bump(t, 0.98, 0.012) - 700 * bump(t, 1.02, 0.012)), slope = of((t) => t * 500);
  assert.deepEqual([down, up, slope, of(() => 0)].map((v) => inDip(v, 250, 1)), [true, false, false, false]); assert.deepEqual([0.98, 1.02].map((t) => inDip(both, 250, t)), [false, true]); assert.deepEqual([down, up, both].map((v) => pointsDown(v, 250, [1.02])[0]), [true, false, false]);
  const row = (...downs: number[]) => { const at = downs.map((_, i) => i * 0.8 + 0.5); return pointsDown(Array.from({ length: 1200 }, (_, i) => at.reduce((s, a, k) => s + 500 * bump(i / 250, a - 0.02, 0.012) - downs[k]! * bump(i / 250, a + 0.02, 0.012), 0)), 250, at); };
  assert.deepEqual(row(400, 400, 1000, 400, 400), [false, false, false, false, false]); assert.deepEqual(row(100, 100, 2500, 100, 100), [false, false, true, false, false]); assert.deepEqual(row(1500, 1500, 500, 1500, 100), [true, true, true, true, false]);
  const y = (v: number[]) => { const s = signalSurface({ file: 's.json', sha256: '', rate: 250, seconds: 2, leads: ['II'] }, [{ id: 'a', shape: { id: 'a', shape: 'arrow', lead: 'II', at: 1 }, n: null } as any], { rate: 250, leads: { II: v } }, { kind: 'rows', leads: ['II'] }), [, base, tip] = /M[\d.]+ ([\d.]+)L[\d.]+ ([\d.]+)L/.exec(s.marks({ u: 0.2, chosen: new Set() } as any))!.map(Number) as [number, number, number]; return { base, tip, c: s.page.cells[0]! }; };
  const d = y(down), o = y(up); assert.ok(d.tip > yOf(d.c, -0.9) && d.base > d.tip && d.base < d.c.bottom); assert.ok(o.tip < yOf(o.c, 0.1) && o.base < o.tip);
});
test('arrows with one label wear its number once, off the trace, on each stretch of the lead', () => {
  const v = Array.from({ length: 2500 }, (_, i) => Math.round(-1500 * Math.exp(-((((i / 250) % 1.7 - 0.55) / 0.04) ** 2))));
  const at = [0.001, 0.34, 0.71, 1.08, 1.44, 1.79, 2.09, 4], s = signalSurface({ file: 's.json', sha256: '', rate: 250, seconds: 10, leads: ['II'] }, [...at.map((t, i) => ({ id: `a${i}`, shape: { id: `a${i}`, shape: 'arrow', lead: 'II', at: t }, n: 0 })), { id: 'z', shape: { id: 'z', shape: 'arrow', lead: 'II', at: 6 }, n: 1 }] as any, { rate: 250, leads: { II: v } }, { kind: 'rows', leads: ['II'] });
  const badges = [...s.marks({ u: 0.2, chosen: new Set() } as any).matchAll(/class="badge"><circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)".*?>(\d+)<\/text>/g)].map((m) => m.slice(1).map(Number)), c = s.page.cells[0]!; assert.deepEqual(badges.map((b) => b[3]), [1, 2]);
  for (const [x, y, r] of badges) assert.ok(v.every((mv, i) => Math.hypot(xOf(c, i / 250) - x!, yOf(c, mv / 1000) - y!) > r!));
});
