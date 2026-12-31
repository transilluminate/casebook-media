import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adopt, areaOf, both, lines, MAP, packed, partOf, placed, sent, HOMES, unclaimed, unpacked, type Found, type Line } from '../draw/anatomy.ts';
import type { Node } from '../format/schema.ts';
import { covers, sizeOf } from '../draw/combine.ts';
import { all, combine, copy, does, drawn, find, group, isCombined, labelsOf, kids, shapesIn, move, pathTo, place, put, remove, separate, settle, shift, solid, tidy, ungroup } from '../format/tree.ts';

const box = (id: string, more: object = {}): Node => ({ id, shape: 'box', from: [0, 0], to: [0.1, 0.1], ...more }), g = (id: string, children: Node[], more: object = {}): Node => ({ id, shape: 'group', children, ...more });
/** The tree as words: a(b c) d. */
const say = (nodes: Node[]): string => nodes.map((n) => (n.shape === 'group' || kids(n).length ? `${n.id}(${say(kids(n))})` : n.id)).join(' ');
const tree = [g('ribs', [box('one', { label: 'First' }), g('two', [box('l'), box('r')], { label: 'Second' })], { label: 'Ribs', colour: 'pink' }), box('loose')], set = (...ids: string[]) => new Set(ids);

test('a shape goes by the nearest label; a label with no shape of its own has no number; the look passes down', () => {
  assert.deepEqual(drawn(tree).map((d) => [d.id, d.n, d.owner, d.colour, d.first]), [['one', 0, 'one', 'pink', true], ['l', 1, 'two', 'pink', true], ['r', 1, 'two', 'pink', false], ['loose', null, null, undefined, false]]);
  assert.deepEqual(labelsOf({ marks: tree as any }).map((l) => [l.label, l.shapes.length]), [['First', 1], ['Second', 2]]);
  // A box straight in Ribs goes by that label, whichever side of the others it's on.
  assert.deepEqual(drawn([g('ribs', [box('a', { label: 'A' }), box('b')], { label: 'Ribs' })]).map((d) => [d.id, d.n, d.label]), [['a', 0, 'A'], ['b', 1, 'Ribs']]);
});
test('drawing by a labelled shape makes it a group with that label, which keeps its id', () => {
  const t = put([box('pvc', { label: 'PVC', colour: 'blue', describe: 'Wide' })], 'pvc', [box('box')]); assert.equal(say(t), 'pvc(box-2 box)'); assert.deepEqual({ ...t[0], children: 0 }, { id: 'pvc', label: 'PVC', describe: 'Wide', colour: 'blue', shape: 'group', children: 0 }); assert.deepEqual((t[0] as any).children[0], box('box-2'));
  assert.equal(say(put(tree, 'two', [box('x')])), 'ribs(one two(l r x)) loose'); assert.equal(say(put(tree, null, [box('x')])), 'ribs(one two(l r)) loose x');
});
test('moved, grouped, ungrouped and put in order, and never into itself', () => {
  assert.equal(say(move(tree, set('loose', 'l'), 'one')), 'ribs(one(box l loose) two(r))'); assert.equal(say(move(tree, set('two'), null)), 'ribs(one) loose two(l r)'); assert.equal(move(tree, set('ribs'), 'two'), tree);
  const made = group(tree, set('one', 'loose')); assert.equal(say(made.nodes), 'ribs(group(one loose) two(l r))'); assert.equal(say(ungroup(made.nodes, 'group')), 'ribs(one loose two(l r))'); assert.equal((find(ungroup(tree, 'ribs'), 'one') as any).colour, 'pink');
  assert.equal(say(group(tree, set('two', 'l')).nodes), 'ribs(one group(two(l r))) loose'); assert.equal(say(shift(tree, 'two', -1)), 'ribs(two(l r) one) loose'); assert.equal(say(shift(tree, 'one', -1)), say(tree)); assert.deepEqual(pathTo(tree, 'r').map((n) => n.id), ['ribs', 'two', 'r']);
});
test('taken away: an empty group goes unless it was given a label, and one never filled stays', () => {
  assert.equal(say(remove([g('a', [box('x')]), g('b', [box('y')], { label: 'B' }), g('new', [])], set('x', 'y'))), 'b() new()'); assert.equal(say(remove(tree, set('one', 'l', 'r'), ['ribs'])), 'ribs(two()) loose'); assert.equal(say(remove(tree, set('one', 'two'), ['ribs'])), 'loose');
});
test('copied: a loose shape beside itself, a labelled one to the same label, a group whole, every id its own', () => {
  const nudge = (s: any) => ({ ...s, from: [0.5, 0.5] }), a = copy(tree, set('loose'), nudge); assert.equal(say(a.nodes), 'ribs(one two(l r)) loose loose-2'); assert.deepEqual(a.ids, ['loose-2']);
  assert.equal(say(copy(tree, set('one'), nudge).nodes), 'ribs(one(box-2 box) two(l r)) loose'); const b = copy(tree, set('ribs'), nudge).nodes, ids = all(b).map((n) => n.id); assert.equal(new Set(ids).size, ids.length); assert.equal(drawn(b).length, 7);
});
test('dragged: before another, or last in a group, or out of them all; a group left empty and unnamed goes', () => {
  assert.equal(say(place(tree, set('loose'), null, 'two')), 'ribs(one loose two(l r))'); assert.equal(say(place(tree, set('loose'), 'two')), 'ribs(one two(l r loose))'); assert.equal(say(place(tree, set('r'), null)), 'ribs(one two(l)) loose r'); assert.equal(say(place(tree, set('r', 'loose'), null, 'one')), 'ribs(r loose one two(l))');
  // By where it is already, nothing moves; and never into itself.
  assert.equal(say(place(tree, set('one'), null, 'one')), say(tree)); assert.equal(say(place(tree, set('l'), null, 'r')), say(tree)); assert.equal(place(tree, set('ribs'), 'two'), tree); assert.equal(place(tree, set('two'), null, 'l'), tree);
  const t = [g('plain', [box('x')]), g('organs', [box('y')], { label: 'Organs' }), box('z', { label: 'Z' })]; assert.equal(say(place(t, set('x'), 'organs')), 'organs(y x) z(z)'.replace('z(z)', 'z')); assert.equal(say(place(t, set('y'), null, 'z', ['organs'])), 'plain(x) y z'); assert.equal(say(place(t, set('x'), 'plain')), 'plain(x) organs(y) z'); assert.equal(say(place(t, set('x'), 'z')), 'organs(y) z(box x)');
  // A group emptied by it gives up its place, and what was in it isn’t lost.
  assert.equal(say(place(t, set('x'), null, 'plain')), 'x organs(y) z'); assert.equal(say(place(t, set('y'), null, 'organs', ['organs'])), 'plain(x) y z');
});
const sq = (id: string, x: number, y: number, w: number, more: object = {}): Node => ({ id, shape: 'box', from: [x, y], to: [x + w, y + w], ...more }), size = (n: Node) => Math.round(covers(n, 1).reduce((t, [out, ...holes]) => t + sizeOf(out!) - holes.reduce((u, h) => u + sizeOf(h), 0), 0) * 1e4) / 1e4;
test('several shapes made into one: joined, cut out or laid over; and each still there to change', () => {
  const t = [sq('a', 0, 0, 0.4, { label: 'Lung', colour: 'pink' }), sq('b', 0.3, 0, 0.2, { label: 'Lobe', colour: 'blue' }), sq('c', 0.1, 0.1, 0.1), box('z')];
  const one = combine(t, 'a', set('a', 'b')); assert.equal(one.id, 'a'); assert.equal(say(one.nodes), 'a(box b) c z'); assert.equal(size(one.nodes[0]!), 0.18); const two = combine(one.nodes, 'a', set('c'), 'cut').nodes; assert.equal(say(two), 'a(box b c) z'); assert.equal(size(two[0]!), 0.17);
  assert.equal(size(combine(t, 'a', set('b'), 'overlap').nodes[0]!), 0.02); assert.equal(size(does(two, ['c'])[0]!), 0.18); assert.equal(size(does(two, ['b'], 'cut')[0]!), 0.13);
  // One shape of its label's, its parts straight after it and looking like it.
  assert.deepEqual(drawn(two).map((d) => [d.id, d.colour, d.owner, d.of]), [['a', 'pink', 'a', undefined], ['box', 'pink', null, 'a'], ['b', 'pink', null, 'a'], ['c', 'pink', null, 'a'], ['z', undefined, null, undefined]]);
  assert.deepEqual(labelsOf({ marks: two as any }).map((l) => [l.label, l.shapes.length]), [['Lung', 1]]); assert.deepEqual(shapesIn(two).map((x) => x.id), ['a', 'z']); assert.deepEqual(pathTo(two, 'c').map((n) => n.id), ['a', 'c']);
  // Taken apart, they're as they were, still sharing the label.
  const apart = separate(two, 'a'); assert.equal(say(apart), 'a(box b c) z'); assert.ok(!isCombined(apart[0])); assert.ok(all(apart).every((n) => !n.op)); assert.equal(find(apart, 'b')!.colour, 'blue'); assert.equal(find(apart, 'b')!.label, 'Lobe');
  assert.equal(say(separate(combine([sq('p', 0, 0, 0.1), sq('q', 0, 0, 0.1)], 'p', set('q')).nodes, 'p')), 'box q');
  // All there is in a group becomes that group; but not one of those things are found in.
  const only = [g('lung', [sq('p', 0, 0, 0.1), sq('q', 0, 0, 0.1)], { label: 'Lung' })]; const up = combine(only, 'q', set('p'), 'cut'); assert.equal(up.id, 'lung'); assert.equal(say(up.nodes), 'lung(q p)'); assert.ok(isCombined(up.nodes[0])); assert.equal(say(separate(up.nodes, 'lung')), 'lung(q p)'); assert.equal(say(combine(only, 'q', set('p'), 'cut', ['lung']).nodes), 'lung(q(box p))'); assert.equal(say(combine([...only, sq('r', 0, 0, 0.1)], 'q', set('r')).nodes), 'lung(p q(box r))');
  // The first label there is does for all of it.
  const named = combine([sq('p', 0, 0, 0.1), sq('q', 0, 0, 0.1, { label: 'Q', describe: 'Look' })], 'p', set('q')).nodes; assert.equal(named[0]!.label, 'Q'); assert.equal(named[0]!.describe, 'Look'); assert.equal(find(named, 'q')!.label, undefined);
});
test('a combined shape: down to its last part it’s just that; only what encloses something can be in one; copies have ids of their own', () => {
  const t = combine([sq('a', 0, 0, 0.4, { label: 'A' }), sq('b', 0.1, 0.1, 0.1)], 'a', set('b'), 'cut').nodes, less = settle(remove(t, set('b'))); assert.equal(say(less), 'a'); assert.equal(less[0]!.label, 'A'); assert.equal(less[0]!.shape, 'box');
  assert.equal(say(settle(place(t, set('b'), null))), 'a b'); assert.equal(find(settle(place(t, set('b'), null)), 'b')!.op, undefined);
  const line: Node = { id: 'l', shape: 'line', points: [[0, 0], [1, 1]] }; assert.ok(!solid(line)); const same = [sq('a', 0, 0, 0.4), line]; assert.equal(combine(same, 'a', set('l')).nodes, same); assert.equal(combine(t, 'b', set('a')).nodes, t); assert.equal(combine(t, 'a', set('a')).nodes, t);
  const twice = copy(t, set('a'), (s) => s).nodes, ids = all(twice).map((n) => n.id); assert.equal(new Set(ids).size, ids.length); assert.equal(twice.length, 2); assert.equal(size(twice[0]!), size(twice[1]!)); assert.equal(say(copy(t, set('b'), (s) => s).nodes), 'a(box b b-2)');
  // One in another counts as whatever it comes to.
  const inner = combine([sq('p', 0, 0, 0.2), sq('q', 0.1, 0, 0.1)], 'p', set('q'), 'cut').nodes[0]!, nest = combine([sq('o', 0, 0, 0.4), inner], 'o', set('p'), 'cut').nodes; assert.equal(size(inner), 0.03); assert.equal(size(nest[0]!), 0.13); assert.equal(say(nest), 'o(box-2 p(box q))');
});
test('whatever’s done in whatever order, no shape is ever lost or doubled, and what comes of it can be kept', () => {
  let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 60; run++) {
    let t: Node[] = [g('organs', [sq('a', 0.1, 0.1, 0.3), sq('b', 0.2, 0.2, 0.3, { label: 'B' })], { label: 'Organs' }), sq('c', 0.3, 0.3, 0.2), g('mine', [sq('d', 0, 0, 0.2), sq('e', 0.5, 0.5, 0.2)], { label: 'Mine' }), sq('f', 0.6, 0.1, 0.2)]; const leaves = () => all(t).filter((n) => n.shape !== 'group').length;
    for (let i = 0; i < 25; i++) {
      const ids = all(t).map((n) => n.id), some = set(ids[rnd(ids.length)]!, ids[rnd(ids.length)]!), to = ids[rnd(ids.length)]!, ops = ['cut', 'overlap', undefined] as const, was = say(t);
      const next = [() => combine(t, to, some, ops[rnd(3)]).nodes, () => place(t, some, to), () => place(t, some, null, to), () => place(t, some, null), () => group(t, some).nodes, () => (isCombined(find(t, to)) ? separate(t, to) : t), () => sent(t, some, 'organs'), () => shift(t, to, 1)][rnd(8)]!; t = settle(next());
      assert.equal(leaves(), 6, `${was} became ${say(t)}`); const now = all(t).map((n) => n.id); assert.equal(new Set(now).size, now.length, say(t)); assert.ok(all(t).every((n) => !isCombined(n) || (n.children.length > 1 && n.children.every(solid))), say(t)); assert.ok(all(t).every((n) => !n.op || all(t).some((p) => isCombined(p) && p.children.includes(n)))); shapesIn(t).forEach((n) => covers(n, 1));
    }
  }
});
test('kept without empty words', () => assert.deepEqual(tidy([g('a', [box('b', { label: ' ' })], { label: ' A ', describe: '' })]), [g('a', [box('b')], { label: 'A' })]));

const piece = (x: number) => ({ points: [[x, 0.1], [x + 0.1, 0.1], [x + 0.1, 0.2]] as [number, number][], holes: [] }), seen = (id: string, n = 1): Found => ({ id, sure: 0.9, size: 1, pieces: Array.from({ length: n }, (_, i) => piece(i * 0.5)) });
const found = [seen('heart'), seen('lungs', 2), seen('clavicles', 2), seen('rib_1', 2), seen('rib_2', 2), seen('rib_3'), seen('vertebra_t4')];
const list = (l: Line[], d = 0): string[] => l.flatMap((x) => [x.key, ...(d < 1 ? list(x.lines, d + 1) : [])]);
test('what’s found is in its place before it’s added, and adding it moves nothing', () => {
  const mine = [box('loose')], before = list(lines(mine, unclaimed(mine, found))); assert.deepEqual(before, ['loose', 'home Organs', 'part lungs', 'part heart', 'home Bones', 'part clavicles', 'home Ribs', 'part rib_1', 'part rib_2', 'part rib_3', 'home Vertebrae', 'part vertebra_t4']);
  // One at a time, in any order: the list reads the same throughout.
  let t: Node[] = mine; for (const id of ['rib_2', 'heart', 'rib_3', 'vertebra_t4', 'clavicles', 'rib_1', 'lungs']) { t = adopt(t, [found.find((f) => f.id === id)!], null).nodes; assert.deepEqual(list(lines(t, unclaimed(t, found))), before, id); }
  assert.deepEqual(unclaimed(t, found), []); assert.deepEqual(labelsOf({ marks: t as any }).map((l) => l.label), ['Lungs', 'Heart', 'Clavicles', '1st ribs', '2nd ribs', '3rd rib', 'T4 vertebra']);
  const lung = find(t, 'lungs')!; assert.equal(partOf(lung), 'lungs'); assert.deepEqual((lung as any).children[1].by, { model: 'FleXray', part: 'lungs', sure: 0.9 });
  // Taken out again, it's back to faint in the same place.
  const less = remove(t, set('2nd-ribs'), ['ribs']); assert.deepEqual(unclaimed(less, found).map((f) => f.id), ['rib_2']); assert.deepEqual(list(lines(less, unclaimed(less, found))), before);
});
test('a group chosen first is where what’s found goes; it isn’t offered twice, and the group isn’t taken for a rib', () => {
  const t = adopt([g('broken', [], { label: 'Broken ribs' })], [seen('rib_3')], 'broken').nodes; assert.equal(say(t), 'broken(3rd-rib)'); assert.equal(partOf(t[0]!), ''); assert.deepEqual(unclaimed(t, [seen('rib_3')]), []);
  // Drawn by hand, or named by hand: either way it's here.
  assert.deepEqual(unclaimed([box('b', { label: 'Heart' }), areaOf(piece(0), () => 'a')], [seen('heart'), seen('spleen')]), []);
});
test('found on a cropped picture, it’s kept by where it is on all of it, and a second look only adds or betters', () => {
  const [f] = placed([seen('heart')], [0.5, 0, 0.5, 1]); assert.deepEqual(f!.pieces[0]!.points[0], [0.5, 0.1]); assert.deepEqual(f!.on, [0.5, 0, 0.5, 1]);
  assert.deepEqual(both([seen('heart'), { ...seen('liver'), sure: 0.6 }], [{ ...seen('heart'), sure: 0.7 }, { ...seen('liver'), sure: 0.8 }, seen('lungs')]).map((x) => [x.id, x.sure]), [['liver', 0.8], ['lungs', 0.9], ['heart', 0.9]]);
  // A crop that cuts through something doesn't replace it with what's left, however sure; and all of it does replace that.
  const cut = { ...seen('heart'), sure: 0.99, on: [0, 0, 0.15, 1], pieces: [{ points: [[0, 0.1], [0.14, 0.1], [0.14, 0.2]] as [number, number][], holes: [] }] }, full = { ...seen('heart'), sure: 0.8, on: [0, 0, 1, 1], pieces: [piece(0.1)] }; assert.equal(both([full], [cut])[0], full); assert.equal(both([cut], [full])[0], full);
  // A gap in a bone comes in as a piece cut out of it, each with an id of its own.
  const p = { ...piece(0), holes: [piece(0).points] }, t = adopt([], [{ ...seen('hips'), pieces: [p, p] }], null).nodes; assert.equal(say(t), 'bones(hip-bones(area(area-2 cut-out) area-3(area-4 cut-out-2)))'); assert.ok(isCombined(find(t, 'area'))); assert.equal(partOf(find(t, 'hip-bones')!), 'hips');
});
test('dragged out of what was found and back again: to where it was, whether or not the group’s still there', () => {
  const t = adopt([g('mine', [], { label: 'Mine' })], [seen('lungs'), seen('heart')], null).nodes; const out = place(t, set('lung', 'heart'), 'mine', null, HOMES); assert.equal(say(out), 'mine(lung heart)');
  const back = sent(out, set('heart'), 'organs'); assert.ok(say(back).includes('organs(heart)')); assert.ok(say(sent(back, set('lung'), 'organs')).includes('organs(lung heart)')); assert.equal(find(back, 'organs')!.label, 'Organs');
  // Anything else goes last there.
  assert.ok(say(sent([...back, box('x')], set('x'), 'organs')).includes('organs(heart x)'));
});
test('how sure it was, spot by spot, is kept small and comes back much the same', () => {
  const map = new Uint8Array(MAP * MAP); for (let i = 0; i < map.length; i++) { const x = i % MAP, y = (i - x) / MAP, d = Math.hypot(x - 90, y - 140); map[i] = d < 50 ? 255 - d * 3 : 0; }
  const p = packed(map), r = unpacked(p); assert.ok(p[3].length < 12000, `${p[3].length}`); assert.ok(map.every((v, i) => Math.abs(v - r[i]!) <= 16)); assert.deepEqual(unpacked(packed(new Uint8Array(MAP * MAP))), new Uint8Array(MAP * MAP));
});
