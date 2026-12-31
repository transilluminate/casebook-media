import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARTS, REGIONS, groupOf, hits, named, nameOf, overlap, percent, regionOf, unfolded, type Found } from '../draw/anatomy.ts';
import { piecesOf } from '../draw/mask.ts';

const seen = (parts: Record<string, number>): Found[] => Object.entries(parts).map(([id, size]) => ({ id, size, sure: 0.95, pieces: [{ points: [[0, 0], [1, 0], [1, 1]], holes: [] }] }));
test('the names are in the model’s own order', () => {
  // From label_schema.json, beside the model. One out of place and a heart is called a lung.
  assert.equal(PARTS.length, 61); for (const [i, id] of [[0, 'background'], [1, 'skull'], [16, 'toes'], [17, 'rib_1'], [28, 'rib_12'], [29, 'sternum'], [30, 'vertebra_c1'], [48, 'vertebra_t12'], [49, 'vertebra_l1'], [53, 'vertebra_l5'], [54, 'hips'], [55, 'sacrum'], [56, 'kidneys'], [57, 'liver'], [58, 'spleen'], [59, 'lungs'], [60, 'heart']] as const) assert.equal(PARTS[i], id);
});
test('every part has a name and a place, and every place only parts there are', () => {
  const placed = new Set(Object.values(REGIONS).flatMap((r) => r.has)); for (const id of PARTS.slice(1)) { assert.ok(nameOf(id, 1), id); assert.ok(placed.has(id), id); } for (const id of placed) assert.ok(PARTS.includes(id), id);
  assert.equal(nameOf('rib_3', 2), '3rd ribs'); assert.equal(nameOf('rib_11', 1), '11th rib'); assert.equal(nameOf('vertebra_t4', 1), 'T4 vertebra'); assert.equal(nameOf('lungs', 2), 'Lungs');
});
test('what a film is of, from what was seen on it', () => {
  assert.equal(regionOf(seen({ tibiae: 0.2, fibulae: 0.1, tarsals: 0.2, radii: 0.18, carpals: 0.07 })), 'ankle'); assert.equal(regionOf(seen({ hips: 0.29, femurs: 0.14, sacrum: 0.11 })), 'pelvis');
  assert.equal(regionOf(seen({ lungs: 0.5, heart: 0.1, scapulae: 0.15, rib_3: 0.05, vertebra_t5: 0.02 })), 'chest'); assert.equal(regionOf(seen({ radii: 0.05, ulnae: 0.03, phalanges: 0.1, metacarpals: 0.1, carpals: 0.05 })), 'wrist');
});
test('many pieces of one thing, biggest first, without the specks', () => {
  const N = 256, at = [[0.2, 0.2, 0.05], [0.5, 0.5, 0.12], [0.8, 0.3, 0.07], [0.1, 0.9, 0.006]], s = Float32Array.from({ length: N * N }, (_, i) => Math.max(...at.map(([x, y, r]) => r! - Math.hypot(((i % N) + 0.5) / N - x!, (Math.floor(i / N) + 0.5) / N - y!))) * N);
  const p = piecesOf(s, N); assert.equal(p.length, 3); assert.ok(p[0]!.points.every(([x, y]) => Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.12) < 0.01));
});
test('bones that touch are told apart; one long bone is never cut in two', () => {
  // Two bars joined at the bottom, then one bar whose middle is scored a little lower.
  const N = 256, bar = (cx: number) => (x: number, y: number) => Math.min(0.04 - Math.abs(x - cx), 0.3 - Math.abs(y - 0.5)), make = (f: (x: number, y: number) => number) => Float32Array.from({ length: N * N }, (_, i) => f(((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N));
  const pair = make((x, y) => (Math.max(bar(0.35)(x, y), bar(0.55)(x, y)) > 0 ? 0.49 : Math.abs(x - 0.45) < 0.15 && Math.abs(y - 0.77) < 0.03 ? 0.1 : -0.4)), dip = make((x, y) => (bar(0.5)(x, y) > 0 ? (Math.abs(y - 0.5) < 0.03 ? 0.1 : 0.49) : -0.4)), cuts = [0.2, 0.4];
  assert.equal(piecesOf(pair, N).length, 1); assert.equal(piecesOf(pair, N, cuts, true).length, 2);
  assert.equal(piecesOf(dip, N, cuts, true).length, 1); assert.equal(piecesOf(dip, N, cuts).length, 2);
});
const box = (x0: number, y0: number, x1: number, y1: number) => ({ points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] as [number, number][][] });
test('what’s under the pointer, smallest first, and not through a hole', () => {
  const f: Found[] = [{ id: 'lungs', sure: 0.94, size: 0.4, pieces: [box(0, 0, 0.8, 0.8)] }, { id: 'rib_4', sure: 0.89, size: 0.05, pieces: [box(0.1, 0.4, 0.7, 0.5)] }, { id: 'hips', sure: 0.98, size: 0.2, pieces: [{ ...box(0.3, 0.3, 0.7, 0.7), holes: [box(0.4, 0.35, 0.6, 0.65).points] }] }];
  assert.deepEqual(hits(f, [0.5, 0.45]).map((x) => x.id), ['rib_4', 'lungs']); assert.deepEqual(hits(f, [0.35, 0.45]).map((x) => x.id), ['rib_4', 'hips', 'lungs']); assert.deepEqual(hits(f, [0.9, 0.9]), []);
});
test('a traced outline gets a name only from something much like it that the model is sure of', () => {
  const f = (sure: number): Found[] => [{ id: 'metacarpals', sure, size: 0.1, pieces: [box(0.1, 0.1, 0.2, 0.5), box(0.3, 0.1, 0.4, 0.5)] }, { id: 'femurs', sure, size: 0.1, pieces: [box(0.6, 0, 0.9, 1)] }];
  assert.equal(named(box(0.31, 0.1, 0.41, 0.5).points, f(0.95))?.name, 'Metacarpal'); assert.equal(named(box(0.6, 0.05, 0.9, 1).points, f(0.95))?.name, 'Femur');
  assert.equal(named(box(0.31, 0.1, 0.41, 0.5).points, f(0.8)), null); assert.equal(named(box(0.1, 0.1, 0.9, 0.9).points, f(0.95)), null);
  assert.ok(Math.abs(overlap(box(0, 0, 1, 1), box(0, 0, 0.5, 1)) - 0.5) < 0.03); assert.equal(overlap(box(0, 0, 0.1, 0.1), box(0.5, 0.5, 1, 1)), 0);
});
test('never rounded up to certain, and each in its group', () => { assert.equal(percent({ sure: 0.9996 }), 99); assert.equal(nameOf('carpals', 1), 'Carpal bones'); assert.deepEqual(['heart', 'femurs', 'rib_2', 'vertebra_l1'].map(groupOf), ['Organs', 'Bones', 'Ribs', 'Vertebrae']); });
test('what starts unfolded', () => { assert.deepEqual(unfolded(seen({ lungs: 1, rib_1: 1, vertebra_t1: 1, clavicles: 1 })), ['Organs', 'Bones']); assert.deepEqual(unfolded(seen({ skull: 1, vertebra_c3: 1 })), ['Bones', 'Vertebrae']); assert.deepEqual(unfolded(seen({ rib_1: 1 })), ['Ribs']); });
