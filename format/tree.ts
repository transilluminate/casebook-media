/**
 * The tree of marks, and every change made to it. A node is a shape or a group of them; either can have a label. A
 * combined shape is a group that's drawn as one shape; what's in it are its parts.
 * Nothing here knows what a shape is, or changes what it's given: each change hands back a new tree.
 */
import type { Combined, Item, Node, Op, Shape, Style } from './schema.ts';

export type Group = Extract<Node, { shape: 'group' }>;
export const isGroup = (n: Node): n is Group => n.shape === 'group';
export const isCombined = (n: Node | undefined): n is Combined => !!n && isGroup(n) && !!n.combined;
export const kids = (n: Node): Node[] => (isGroup(n) ? n.children : []);
/** Whether it encloses something, so it can be part of a combined shape. A group of nothing else counts, taken as one. */
export const solid = (n: Node): boolean => (isGroup(n) ? n.children.length > 0 && n.children.every(solid) : ['area', 'box', 'ellipse'].includes(n.shape));
export const labelled = (n: Node) => !!n.label?.trim();

/** Every node, in order, each before what's in it. */
export const all = (nodes: Node[]): Node[] => nodes.flatMap((n) => [n, ...all(kids(n))]);
/** Every shape that's drawn. A combined one counts as one; its parts are only here if they're what was asked about. */
export const shapesIn = (nodes: Node[]): (Shape | Combined)[] => nodes.flatMap((n) => (isCombined(n) ? [n] : isGroup(n) ? shapesIn(n.children) : [n]));
/** The way down to a node, itself last. Empty if it isn't there. */
export function pathTo(nodes: Node[], id: string | null | undefined): Node[] {
  for (const n of nodes) { if (n.id === id) return [n]; const p = pathTo(kids(n), id); if (p.length) return [n, ...p]; }
  return [];
}
export const find = (nodes: Node[], id: string | null | undefined) => pathTo(nodes, id).at(-1);
export const parentOf = (nodes: Node[], id: string) => pathTo(nodes, id).at(-2) as Group | undefined;
/** The combined shape it's a part of, if it is: the nearest. */
export const wholeOf = (nodes: Node[], id: string): Combined | null => { const p = parentOf(nodes, id); return isCombined(p) ? p : null; };

/** A shape as it's drawn: whose label it carries, that label's number, and the look it ends up with. */
export interface Drawn<S = Shape | Combined> extends Style { id: string; shape: S; /** Of a part: the combined shape it's in. It's only shown while that's being worked on. */ of?: string; /** From 0. Null if no label covers it. */ n: number | null; /** The node with the label. */ owner: string | null; label: string; describe: string; tissue?: string | undefined; /** The first shape of its label. */ first: boolean }
/**
 * The tree as a list to draw. A shape goes by the nearest label above it, or its own. Labels are numbered in order, but
 * only those with a shape to put the number on: the rest are headings. Colour, outline and fill pass down till something sets its own.
 * The parts of a combined shape come straight after it, looking like it, but aren't shapes of its label's.
 */
export function drawn<S = Shape | Combined>(nodes: Node[]): Drawn<S>[] {
  const out: Drawn<S>[] = [], numbers = new Map<string, number>();
  const walk = (list: Node[], over: Style & { tissue?: string | undefined }, owner: Node | null) => {
    for (const n of list) {
      const look = { colour: n.colour ?? over.colour, line: n.line ?? over.line, fill: n.fill ?? over.fill, tissue: n.tissue ?? over.tissue }, mine = labelled(n) ? n : owner;
      if (isGroup(n) && !n.combined) { walk(n.children, look, mine); continue; }
      const first = !!mine && !numbers.has(mine.id); if (first) numbers.set(mine.id, numbers.size);
      out.push({ id: n.id, shape: n as S, n: mine ? numbers.get(mine.id)! : null, owner: mine?.id ?? null, label: mine?.label ?? '', describe: mine?.describe ?? '', ...look, first });
      const whole = out.at(-1)!, parts = (of: Node) => { for (const c of kids(of)) { out.push({ ...whole, id: c.id, shape: c as S, of: of.id, owner: null, label: '', describe: '', first: false }); parts(c); } }; parts(n);
    }
  };
  walk(nodes, {}, null); return out;
}
export interface Label { id: string; n: number; label: string; describe: string; shapes: (Shape | Combined)[] }
/** Every numbered label, with the shapes that go by it. */
export function labelsOf(item: Pick<Item, 'marks'>): Label[] {
  const out: Label[] = [];
  for (const d of drawn(item.marks)) if (d.n !== null && !d.of) (out[d.n] ??= { id: d.owner!, n: d.n, label: d.label, describe: d.describe, shapes: [] }).shapes.push(d.shape);
  return out;
}

// ---- Changes
/** A node swapped for what `work` makes of it: another, several, or none. */
export const edit = (nodes: Node[], id: string, work: (n: Node) => Node | Node[]): Node[] => nodes.flatMap((n) => (n.id === id ? work(n) : isGroup(n) ? { ...n, children: edit(n.children, id, work) } : n));
export const without = (nodes: Node[], ids: ReadonlySet<string>): Node[] => nodes.filter((n) => !ids.has(n.id)).map((n) => (isGroup(n) ? { ...n, children: without(n.children, ids) } : n));
/** Of those chosen, the ones not inside another that is, in the tree's order. */
export const topmost = (nodes: Node[], ids: ReadonlySet<string>): Node[] => nodes.flatMap((n) => (ids.has(n.id) ? [n] : topmost(kids(n), ids)));

/** A name for a new node that nothing else has: the plain word, then word-2 and on. */
export function freshId(nodes: Node[], word: string, taken: ReadonlySet<string> = new Set()): string {
  const used = new Set([...all(nodes).map((n) => n.id), ...taken]), base = word.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 6).join('-') || 'mark';
  for (let n = 1; ; n++) { const id = n === 1 ? base : `${base}-${n}`; if (!used.has(id)) return id; }
}
const only = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** A labelled shape made into a group that has its label, so more can go by it. The label keeps its id, and the shape gets one. */
function opened(nodes: Node[], n: Shape): Group {
  const { id, label, describe, tissue, colour, line, fill, op, ...rest } = n;
  return { id, ...only({ label, describe, tissue, colour, line, fill, op }), shape: 'group', children: [{ ...rest, id: freshId(nodes, n.shape === 'outline' ? (n.closed ? 'area' : 'line') : n.shape) } as Node] };
}
/** Puts nodes in a group, after what's there; by a labelled shape, making it a group; or, with nowhere given, at the end. */
export function put(nodes: Node[], into: string | null, what: Node[]): Node[] {
  if (!into || !find(nodes, into)) return [...nodes, ...what];
  // What's coming in may be about to use the name the shape would be given.
  return edit(nodes, into, (n) => { const g = isGroup(n) ? n : opened([...nodes, ...what], n); return { ...g, children: [...g.children, ...what] }; });
}
/** Moves nodes elsewhere, in the order they were. Never into themselves. */
export function move(nodes: Node[], ids: ReadonlySet<string>, into: string | null): Node[] {
  if (pathTo(nodes, into).some((n) => ids.has(n.id))) return nodes;
  return put(without(nodes, ids), into, topmost(nodes, ids));
}
/** Moves nodes to just before another, or with none named, to the end of a group or of everything. A group left empty with no label goes; so do `homes`. */
export function place(nodes: Node[], ids: ReadonlySet<string>, into: string | null, before: string | null = null, homes: string[] = []): Node[] {
  if (before) into = parentOf(nodes, before)?.id ?? null;
  if (pathTo(nodes, into).some((n) => ids.has(n.id))) return nodes;
  // Before itself, or another that's moving too, is before the next that isn't.
  if (before) { const beside = into ? kids(find(nodes, into)!) : nodes; before = beside.slice(beside.findIndex((n) => n.id === before)).find((n) => !ids.has(n.id))?.id ?? null; }
  // A group this empties can be the very one it's put in, or beside: then it's kept, or gives up its place.
  const what = topmost(nodes, ids), swept = remove(nodes, ids, homes), gone = (id: string | null) => !!id && !find(swept, id), rest = gone(into) || gone(before) ? without(nodes, ids) : swept;
  return before ? edit(rest, before, (n) => (gone(before) ? what : [...what, n])) : put(rest, into, what);
}
/** One place earlier or later among its neighbours. */
export function shift(nodes: Node[], id: string, by: -1 | 1): Node[] {
  const i = nodes.findIndex((n) => n.id === id); if (i < 0) return nodes.map((n) => (isGroup(n) ? { ...n, children: shift(n.children, id, by) } : n));
  const j = i + by; if (j < 0 || j >= nodes.length) return nodes;
  const out = [...nodes]; [out[i], out[j]] = [out[j]!, out[i]!]; return out;
}
/** Makes a group of what's chosen, where the first of it was. */
export function group(nodes: Node[], ids: ReadonlySet<string>): { nodes: Node[]; id: string } {
  const what = topmost(nodes, ids), id = freshId(nodes, 'group'), first = what[0]; if (!first) return { nodes, id };
  const holder: Node = { id, shape: 'group', children: what }, rest = new Set(what.slice(1).map((n) => n.id));
  return { nodes: edit(without(nodes, rest), first.id, () => holder), id };
}
/** A part of a combined shape, from anything that can be. While it's one it goes by the whole's look, but keeps its own for if it's ever taken out. */
const part = (n: Node, op?: Op): Node => { const { op: _, ...rest } = n; return { ...rest, ...(op && { op }), ...(isGroup(n) && { combined: true, children: n.children.map((c) => part(c, c.op)) }) } as Node; };
/**
 * Makes one shape of several: the first, with the rest joined on, cut out, or laid over. If the first is combined already
 * they're added to it. It stays where the first was, with its label and look, or else the first label among them. If that
 * was a group with nothing else in it, the group becomes the shape, unless it's one of `homes`.
 */
export function combine(nodes: Node[], first: string, ids: ReadonlySet<string>, op?: Op, homes: string[] = []): { nodes: Node[]; id: string } {
  const base = find(nodes, first), rest = new Set([...ids].filter((x) => x !== first)), more = topmost(nodes, rest);
  if (!base || !more.length || ![base, ...more].every(solid) || pathTo(nodes, first).some((n) => rest.has(n.id)) || more.some((n) => pathTo(nodes, n.id).some((x) => x.id === first))) return { nodes, id: first };
  const over = parentOf(nodes, first), all = over && !over.combined && !homes.includes(over.id) && !isGroup(base) && !labelled(base) && over.children.every((c) => c.id === first || rest.has(c.id)), into = all ? over.id : first;
  const from = all ? { ...over, children: [base] } : isGroup(base) ? base : opened(nodes, base), named = labelled(from) ? null : more.find(labelled);
  const whole = { ...from, ...(named && only({ label: named.label, describe: named.describe })), combined: true as const, children: [...from.children.map((c) => part(c, c.op)), ...more.map((n) => { const p = part(n, op); if (n !== named) return p; const { label: _, ...bare } = p; return bare as Node; })] };
  return { nodes: settle(edit(without(nodes, rest), into, () => whole as Node)), id: into };
}
/** The other way: its parts are shapes again, in a group if it has a label for them to share. */
export function separate(nodes: Node[], id: string): Node[] {
  const n = find(nodes, id); if (!isCombined(n)) return nodes; const { combined: _, ...rest } = n;
  return settle(labelled(n) ? edit(nodes, id, () => rest as Node) : ungroup(edit(nodes, id, () => rest as Node), id));
}
/** What a part does to those before it. */
export const does = (nodes: Node[], ids: Iterable<string>, op?: Op): Node[] => [...ids].reduce((t, id) => edit(t, id, (n) => { const { op: _, ...rest } = n; return { ...rest, ...(op && { op }) } as Node; }), nodes);
/** Put right after any change: only a part does anything to others, and a combined shape down to its last part is just that, by the whole's name and label. */
export const settle = (nodes: Node[], inOne = false): Node[] => nodes.flatMap((n): Node[] => {
  if (n.op && !inOne) { const { op: _, ...rest } = n; n = rest as Node; }
  if (!isGroup(n)) return [n]; if (!n.combined) return [{ ...n, children: settle(n.children) }];
  const parts = settle(n.children.map((c) => (isGroup(c) && !c.combined ? part(c, c.op) : c)), true); if (!parts.length) return []; if (parts.length > 1) return [{ ...n, children: parts }];
  const { op: _, ...last } = parts[0]!, { id, label, describe, tissue, colour, line, fill, op } = n; return [{ ...last, id, ...only({ label, describe, tissue, colour, line, fill, op }) } as Node];
});
/** Undoes a group: what was in it takes its place, with the look it gave them. Its label goes. */
export const ungroup = (nodes: Node[], id: string): Node[] => edit(nodes, id, (g) => (isGroup(g) ? g.children.map((c) => ({ ...(g.colour && { colour: g.colour }), ...(g.line && { line: g.line }), ...(g.fill !== undefined && { fill: g.fill }), ...(g.tissue && { tissue: g.tissue }), ...c }) as Node) : g));
/** Takes nodes away. A group left with nothing goes too, unless someone gave it a label; `homes` go regardless. */
export function remove(nodes: Node[], ids: ReadonlySet<string>, homes: string[] = []): Node[] {
  const sweep = (list: Node[]): Node[] => list.filter((n) => !ids.has(n.id)).flatMap((n) => { if (!isGroup(n) || !n.children.length) return [n]; const children = sweep(n.children); return children.length || (labelled(n) && !homes.includes(n.id)) ? [{ ...n, children }] : []; });
  return sweep(nodes);
}
/** As it's kept: words trimmed, and none where there are none. */
export const tidy = (nodes: Node[]): Node[] => nodes.map((n) => {
  const { label, describe, ...rest } = n, [l, d] = [label?.trim(), describe?.trim()];
  return { ...rest, ...(l && { label: l }), ...(d && { describe: d }), ...(isGroup(n) && { children: tidy(n.children) }) } as Node;
});
/** Makes another of a node, and of all that's in it, with ids nothing in the tree has. */
const twinner = (nodes: Node[], alter: (s: Shape) => Shape) => {
  const made = new Set<string>(), twin = (n: Node, word = n.id.replace(/-\d+$/, '')): Node => { const id = freshId(nodes, word, made); made.add(id); return isGroup(n) ? { ...n, id, children: n.children.map((c) => twin(c)) } : { ...alter(n), id } as Node; }; return twin;
};
/** Copies of nodes from anywhere, put at the end. */
export function paste(nodes: Node[], what: Node[], alter: (s: Shape) => Shape): { nodes: Node[]; ids: string[] } {
  const twin = twinner(nodes, alter), more = what.map((n) => twin(n)); return { nodes: [...nodes, ...more], ids: more.map((n) => n.id) };
}
/** Another of each, right after it, with ids of their own. A label's shape is copied to the same label. */
export function copy(nodes: Node[], ids: ReadonlySet<string>, alter: (s: Shape) => Shape): { nodes: Node[]; ids: string[] } {
  const out: string[] = [], twin = twinner(nodes, alter);
  let next = nodes;
  for (const n of topmost(nodes, ids)) {
    const shares = !isGroup(n) && labelled(n) && !wholeOf(nodes, n.id), t = shares ? twin(n, n.shape) : twin(n); out.push(t.id);
    if (shares) { const { label: _l, describe: _d, colour: _c, line: _i, fill: _f, tissue: _t, ...bare } = t as Shape; next = put(next, n.id, [bare as Node]); }
    else next = edit(next, n.id, (x) => [x, t]);
  }
  return { nodes: next, ids: out };
}
