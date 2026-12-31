/** One shape out of several: what's covered once its parts have been joined, cut out and laid over each other, in turn. */
import * as pc from 'polygon-clipping';
import type { Node, PictureShape } from '../format/schema.ts';
import { isGroup } from '../format/tree.ts';
import { bent } from './bend.ts';
import { spun } from './surface.ts';
import type { Pt } from './surface.ts';

/** An edge, then the edges of any holes in it. Fractions of the picture. */
export type Ring = Pt[];
const { union, difference, intersection } = (pc as unknown as { default?: typeof pc }).default ?? pc;
const known = new WeakMap<Node, Ring[][]>();

/**
 * What a shape covers, a piece at a time. A node never changes, only gets replaced, so each is worked out once.
 * wide: the picture's width over its height, since turning something needs a fraction across to be as long as one down.
 */
export function covers(n: Node, wide: number): Ring[][] { let c = known.get(n); if (!c) known.set(n, (c = work(n, wide))); return c; }
function work(n: Node, wide: number): Ring[][] {
  const turned = (p: Pt[], [x, y]: Pt, by = 0): Ring[][] => [[by ? p.map((q): Pt => { const [a, b] = spun([(q[0] - x) * wide, q[1] - y], [0, 0], by); return [x + a / wide, y + b]; }) : p]];
  if (n.shape === 'area') return [[bent(n, true)]];
  if (n.shape === 'box' && 'to' in n && Array.isArray(n.from)) { const [a, b] = [n.from, n.to as Pt]; return turned([a, [b[0], a[1]], b, [a[0], b[1]]], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], (n as Extract<PictureShape, { shape: 'box' }>).turn); }
  if (n.shape === 'ellipse') return turned(Array.from({ length: 48 }, (_, i): Pt => [n.at[0] + n.r[0] * Math.cos((i * Math.PI) / 24), n.at[1] + n.r[1] * Math.sin((i * Math.PI) / 24)]), n.at, n.turn);
  if (!isGroup(n)) return [];
  return n.children.reduce<Ring[][]>((so, c) => {
    const more = covers(c, wide);
    // Lines that only just touch can defeat it. Then the part does nothing, rather than all of it going.
    try { return (c.op === 'cut' ? (so.length && more.length ? difference(so, more) : so) : c.op === 'overlap' ? (so.length && more.length ? intersection(so, more) : []) : so.length ? union(so, more) : union(more)).map((p) => p.map((r) => r.slice(0, -1))); } catch { return so; }
  }, []);
}
/** How much is inside an edge, regardless of holes. */
export const sizeOf = (p: Ring) => Math.abs(p.reduce((t, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return t + x * b - a * y; }, 0)) / 2;
/** How much of one is over another: 0 to 1. */
export function shared(n: Node, over: Node, wide: number): number {
  const sum = (c: Ring[][]) => c.reduce((t, [out, ...holes]) => t + sizeOf(out!) - holes.reduce((u, h) => u + sizeOf(h), 0), 0), [a, b] = [covers(n, wide), covers(over, wide)], all = sum(a);
  try { return all && b.length ? sum(intersection(a, b).map((p) => p.map((r) => r.slice(0, -1)))) / all : 0; } catch { return 0; }
}
export const within = ([x, y]: Pt, p: Ring) => p.reduce((on, a, i) => { const b = p[(i + 1) % p.length]!; return a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) ? !on : on; }, false);
/** Whether a spot is in what's covered: inside an odd number of edges. */
export const covered = (q: Pt, c: Ring[][]) => c.some((p) => p.filter((r) => within(q, r)).length % 2 === 1);
