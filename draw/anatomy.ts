/** What the X-ray model can name, in words, and which of it belongs to which part of the body. */
import type { Combined, Node, Shape } from '../format/schema.ts';
import { all, edit, find, freshId, isCombined, isGroup, kids, place, put, shapesIn, without } from '../format/tree.ts';
import { bent } from './bend.ts';
import { covers } from './combine.ts';
import type { Hands } from './fit.ts';
import type { Piece } from './mask.ts';
import type { Pt } from './surface.ts';

export interface Found { id: string; /** How sure it is, on average, of what's inside: 0.5 to 1. */ sure: number; /** Its share of the picture, for working out what the film is of. */ size: number; /** Outlines, in fractions of the picture, biggest first. */ pieces: Piece[]; /** The part of the picture it was looking at, if not all of it: that's what the map covers. */ on?: number[]; /** How sure it is at each spot, 0 to 255: MAP by MAP, the picture in the middle of a square. */ map?: Uint8Array }
export const MAP = 256;
/** Never rounded up to certain. */
export const percent = (f: Pick<Found, 'sure'>) => Math.floor(f.sure * 100);
/** In the order the model gives them. The first is everything else. */
export const PARTS = ['background', 'skull', 'scapulae', 'clavicles', 'humeri', 'phalanges', 'metacarpals', 'carpals', 'radii', 'ulnae', 'tibiae', 'femurs', 'patellae', 'fibulae', 'metatarsals', 'tarsals', 'toes', ...run('rib_', 1, 12), 'sternum', ...run('vertebra_c', 1, 7), ...run('vertebra_t', 1, 12), ...run('vertebra_l', 1, 5), 'hips', 'sacrum', 'kidneys', 'liver', 'spleen', 'lungs', 'heart'];
function run(name: string, a: number, b: number) { return Array.from({ length: b - a + 1 }, (_, i) => `${name}${a + i}`); }
const ribs = run('rib_', 1, 12), C = (a: number, b: number) => run('vertebra_c', a, b), T = (a: number, b: number) => run('vertebra_t', a, b), L = (a: number, b: number) => run('vertebra_l', a, b);
export const REGIONS: Record<string, { name: string; has: string[] }> = {
  chest: { name: 'Chest', has: ['lungs', 'heart', 'clavicles', 'scapulae', 'sternum', 'humeri', 'liver', 'spleen', ...ribs, ...C(6, 7), ...T(1, 12), ...L(1, 2)] },
  abdomen: { name: 'Abdomen', has: ['liver', 'spleen', 'kidneys', 'hips', 'sacrum', 'femurs', ...ribs.slice(6), ...T(10, 12), ...L(1, 5)] },
  pelvis: { name: 'Pelvis and hips', has: ['hips', 'femurs', 'sacrum', ...L(3, 5)] },
  knee: { name: 'Thigh, knee and shin', has: ['femurs', 'patellae', 'tibiae', 'fibulae'] },
  ankle: { name: 'Ankle and foot', has: ['tibiae', 'fibulae', 'tarsals', 'metatarsals', 'toes'] },
  shoulder: { name: 'Shoulder', has: ['humeri', 'scapulae', 'clavicles', 'lungs', ...ribs] },
  elbow: { name: 'Upper arm and elbow', has: ['humeri', 'radii', 'ulnae'] },
  wrist: { name: 'Forearm, wrist and hand', has: ['radii', 'ulnae', 'carpals', 'metacarpals', 'phalanges'] },
  neck: { name: 'Neck', has: ['skull', 'clavicles', ...C(1, 7), ...T(1, 4)] },
  back: { name: 'Back', has: ['sacrum', 'hips', ...ribs, ...T(1, 12), ...L(1, 5)] },
  skull: { name: 'Skull', has: ['skull', ...C(1, 4)] },
};
/** One of it, and more than one. The model can't tell left from right, and nor does this. */
const NAMES: Record<string, [string, string]> = {
  skull: ['Skull', 'Skull'], scapulae: ['Scapula', 'Scapulae'], clavicles: ['Clavicle', 'Clavicles'], humeri: ['Humerus', 'Humeri'], phalanges: ['Phalanx', 'Phalanges'], metacarpals: ['Metacarpal', 'Metacarpals'], carpals: ['Carpal bone', 'Carpal bones'],
  radii: ['Radius', 'Radii'], ulnae: ['Ulna', 'Ulnae'], tibiae: ['Tibia', 'Tibiae'], femurs: ['Femur', 'Femurs'], patellae: ['Patella', 'Patellae'], fibulae: ['Fibula', 'Fibulae'], metatarsals: ['Metatarsal', 'Metatarsals'], tarsals: ['Tarsal bone', 'Tarsal bones'], toes: ['Toe', 'Toes'],
  sternum: ['Sternum', 'Sternum'], sacrum: ['Sacrum', 'Sacrum'], hips: ['Hip bone', 'Hip bones'], lungs: ['Lung', 'Lungs'], heart: ['Heart', 'Heart'], liver: ['Liver', 'Liver'], spleen: ['Spleen', 'Spleen'], kidneys: ['Kidney', 'Kidneys'],
};
export function nameOf(id: string, pieces: number): string {
  const rib = /^rib_(\d+)$/.exec(id), bone = /^vertebra_(\w+)$/.exec(id);
  if (rib) { const n = Number(rib[1]); return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} rib${pieces > 1 ? 's' : ''}`; }
  return bone ? `${bone[1]!.toUpperCase()} vertebra` : NAMES[id]![pieces > 1 || MANY.has(id) ? 1 : 0];
}
export const GROUPS = ['Organs', 'Bones', 'Ribs', 'Vertebrae'];
const ORGANS = new Set(['lungs', 'heart', 'liver', 'spleen', 'kidneys']);
export const groupOf = (id: string) => (id.startsWith('rib_') ? 'Ribs' : id.startsWith('vertebra_') ? 'Vertebrae' : ORGANS.has(id) ? 'Organs' : 'Bones');
// ---- Where it goes among the marks. What's been found already has its place there, faintly, so adding it moves nothing.
export const MODEL = 'FleXray';
/** What found it, and how its outlines were drawn. Found some other way, it's shown till it can be looked at again. */
export const FOUND_BY = `${MODEL}, curves`;
/** The group each kind goes in, by id: it keeps its place under any label. */
export const homeOf = (id: string) => groupOf(id).toLowerCase();
export const HOMES = GROUPS.map((g) => g.toLowerCase());
const ORDER = [...ORGANS, ...PARTS.slice(1).filter((p) => !ORGANS.has(p))];
/** What a mark was found as: its own shape, or every piece in it. A group someone has put a labelled rib in isn't one. A combined shape is what the first of its parts was. */
export const partOf = (n: Node): string => (isCombined(n) ? partOf(n.children[0]!) : isGroup(n) ? (n.children.length && n.children.every((c) => (!isGroup(c) || isCombined(c)) && !c.label && partOf(c) && partOf(c) === partOf(n.children[0]!)) ? partOf(n.children[0]!) : '') : n.by?.model === MODEL ? n.by.part ?? '' : '');
/** Where something of a rank goes in a list: after what comes before it, or else before what comes after. Things of no rank (-1) are left be. */
function slot(ranks: number[], mine: number): number { const before = ranks.findLastIndex((r) => r >= 0 && r < mine), after = ranks.findIndex((r) => r > mine); return before >= 0 ? before + 1 : after >= 0 ? after : ranks.length; }
const insert = <T,>(list: T[], rank: (t: T) => number, one: T) => { const i = slot(list.map(rank), rank(one)); return [...list.slice(0, i), one, ...list.slice(i)]; };

/** A line of the list: a mark, something found but not yet added, or the group some would go in. */
export interface Line { key: string; node?: Node; found?: Found; /** One of GROUPS. */ home?: string; /** Of a home: what's found and not yet added. */ left: Found[]; lines: Line[] }
const rankOf = (l: Line) => (l.home ? HOMES.indexOf(l.home.toLowerCase()) : -1), rankIn = (l: Line) => ORDER.indexOf(l.found?.id ?? (l.node ? partOf(l.node) : ''));
/** The marks, with what's been found in its place among them. */
export function lines(nodes: Node[], found: Found[]): Line[] {
  const ghosts = (g: string) => found.filter((f) => groupOf(f.id) === g).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map((f): Line => ({ key: `part ${f.id}`, found: f, left: [], lines: [] }));
  const one = (n: Node, home = false): Line => {
    const g = isGroup(n) ? GROUPS[HOMES.indexOf(n.id)] : undefined, part = partOf(n), line: Line = { key: g ? `home ${g}` : part ? `part ${home ? part : `@${n.id}`}` : n.id, node: n, left: [], lines: kids(n).map((c) => one(c, !!g)) };
    if (!g) return line; const more = ghosts(g); return { ...line, home: g, left: more.map((l) => l.found!), lines: more.reduce((all, l) => insert(all, rankIn, l), line.lines) };
  };
  return GROUPS.reduce((all, g) => { const some = ghosts(g), there = find(nodes, g.toLowerCase()); return some.length && !(there && isGroup(there)) ? insert(all, rankOf, { key: `home ${g}`, home: g, left: some.map((l) => l.found!), lines: some }) : all; }, nodes.map((n) => one(n)));
}
/** An outline as a shape: an area, or with holes in it, one combined with what's cut out. `name` gives each its id. */
export function areaOf(p: Piece, name: (word: string) => string = () => '', more: object = {}): Shape | Combined {
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5, area = (points: Pt[], bends?: Hands[]) => ({ shape: 'area' as const, points, smooth: true, ...(bends && { handles: Object.fromEntries(bends.map((h, i) => [i, h.map(r5) as Hands])) }) }); if (!p.holes.length) return { id: name('area'), ...more, ...area(p.points, p.handles) };
  return { id: name('area'), shape: 'group', combined: true, children: [{ id: name('area'), ...more, ...area(p.points, p.handles) }, ...p.holes.map((h, i) => ({ id: name('cut-out'), op: 'cut' as const, ...area(h, p.bends?.[i]) }))] };
}
/** With one of the groups things are found in, there or not: where it's shown. */
const housed = (nodes: Node[], home: string): Node[] => (find(nodes, home) ? nodes : insert(nodes, (n) => HOMES.indexOf(n.id), { id: home, label: GROUPS[HOMES.indexOf(home)]!, shape: 'group', children: [] }));
/** Puts marks in one of those groups, whether or not it had anything in it. What was found goes back to its own place there; the rest go last. */
export function sent(nodes: Node[], ids: ReadonlySet<string>, home: string): Node[] {
  nodes = place(housed(nodes, home), ids, home, null, HOMES); const back = kids(find(nodes, home)!).filter((n) => ids.has(n.id) && ORDER.includes(partOf(n)));
  nodes = without(nodes, new Set(back.map((n) => n.id))); return edit(nodes, home, (h) => ({ ...h, children: back.reduce((list, n) => insert(list, (x) => ORDER.indexOf(partOf(x)), n), kids(h)) }) as Node);
}
/** Adds what was found: to the group named, or else where it was already shown. */
export function adopt(nodes: Node[], found: Found[], into: string | null): { nodes: Node[]; ids: string[] } {
  const ids: string[] = [];
  for (const f of found) {
    const label = nameOf(f.id, f.pieces.length), id = freshId(nodes, label), by = { model: MODEL, part: f.id, sure: Math.round(f.sure * 100) / 100 }, taken = new Set([id]); ids.push(id);
    const name = (word: string) => { const own = freshId(nodes, word, taken); taken.add(own); return own; };
    const shapes = f.pieces.map((p) => areaOf(p, name, { by })), node: Node = shapes.length === 1 ? { ...shapes[0]!, id, label } : { id, label, shape: 'group', children: shapes }, home = homeOf(f.id), there = find(nodes, home);
    if (into) nodes = put(nodes, into, [node]);
    else {
      if (!there || !isGroup(there)) nodes = housed(nodes, home);
      nodes = edit(nodes, home, (h) => (isGroup(h) ? { ...h, children: insert(h.children, (n) => ORDER.indexOf(partOf(n)), node) } : h));
    }
  }
  return { nodes, ids };
}
/** What a look at part of a picture found, in fractions of the whole of it. */
export function placed(found: Found[], [x, y, w, h]: number[]): Found[] {
  const r = (v: number) => Math.round(v * 1e4) / 1e4, whole = (p: Pt[]) => p.map(([a, b]): Pt => [r(x! + a * w!), r(y! + b * h!)]), bent = (b: Hands[]) => b.map(([p, q, s, t]): Hands => [p * w!, q * h!, s * w!, t * h!]);
  return found.map((f) => ({ ...f, on: [x!, y!, w!, h!], pieces: f.pieces.map((p) => ({ points: whole(p.points), ...(p.handles && { handles: bent(p.handles) }), holes: p.holes.map(whole), ...(p.bends && { bends: p.bends.map(bent) }) })) }));
}
/** Whether a look at that part of the picture had all of it in view. */
const saw = (on: number[] | undefined, f: Found) => { if (!on) return true; const [x, y, w, h] = on as [number, number, number, number]; return f.pieces.every((p) => p.points.every(([a, b]) => a > x - 0.01 && a < x + w + 0.01 && b > y - 0.01 && b < y + h + 0.01)); };
/** Two looks at a picture, say before a crop and after: of each thing, the one that saw all of it, or else the surer. Nothing found is lost by looking again. */
export function both(was: Found[], now: Found[]): Found[] {
  const all = new Map(was.map((f) => [f.id, f]));
  for (const f of now) { const old = all.get(f.id); if (!old || (saw(f.on, old) && (!saw(old.on, f) || f.sure >= old.sure))) all.set(f.id, f); }
  return [...all.values()].sort((a, b) => PARTS.indexOf(a.id) - PARTS.indexOf(b.id));
}
/**
 * What's been found, kept beside the item (detected.json), so nobody has to wait for it twice. It's only what a model
 * thinks: nothing there is a mark till someone adds it. `looks`: the parts of the picture it has been shown.
 */
export interface Detected { model: string; /** Which picture, by its SHA-256. */ for: string; looks: string[]; guess: string; found: (Omit<Found, 'map'> & { /** How sure, spot by spot: the corner it starts at, how wide, then 0 to 15 for each spot, a letter each, with runs of the same counted. */ map?: [number, number, number, string] })[] }
const LETTERS = 'abcdefghijklmnop';
export function packed(map: Uint8Array): [number, number, number, string] {
  let x0 = MAP, y0 = MAP, x1 = -1, y1 = -1; map.forEach((v, i) => { if (v >= 16) { const x = i % MAP, y = (i - x) / MAP; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }); if (x1 < 0) return [0, 0, 0, ''];
  let out = '', last = -1, run = 0; const flush = () => { if (run) out += LETTERS[last]! + (run > 1 ? run : ''); };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = map[y * MAP + x]! >> 4; if (v === last) run++; else { flush(); last = v; run = 1; } } flush();
  return [x0, y0, x1 - x0 + 1, out];
}
export function unpacked([x0, y0, wide, text]: [number, number, number, string]): Uint8Array {
  const out = new Uint8Array(MAP * MAP); let i = 0; if (wide) for (const [, c, n] of text.matchAll(/([a-p])(\d*)/g)) for (let k = 0; k < (Number(n) || 1); k++, i++) out[(y0 + Math.floor(i / wide)) * MAP + x0 + (i % wide)] = LETTERS.indexOf(c!) * 17; return out;
}
/** An outline as it's drawn, not just its points, which can be far apart. */
const curvy = (p: Piece): Piece => { let c = curves.get(p); if (!c) curves.set(p, (c = { points: line(p.points, p.handles), holes: p.holes.map((h, i) => line(h, p.bends?.[i])) })); return c; }, curves = new WeakMap<Piece, Piece>(), line = (points: Pt[], h?: Hands[]) => bent({ points, smooth: true, ...(h && { handles: Object.fromEntries(h.map((x, i) => [i, x])) }) }, true);
/** What's found and not yet among the marks: not added before, nor drawn or named by hand. */
export function unclaimed(nodes: Node[], found: Found[], wide = 1): Found[] {
  const every = all(nodes), had = new Set(every.map(partOf)), names = new Set(every.map((n) => n.label ?? '')), areas = shapesIn(nodes).flatMap((s) => (partOf(s) || (s.shape !== 'area' && s.shape !== 'group') ? [] : covers(s, wide).map((p) => ({ points: p[0]!, holes: p.slice(1) }))));
  return found.filter((f) => !had.has(f.id) && !names.has(nameOf(f.id, f.pieces.length)) && !areas.some((a) => overlap(a, curvy(f.pieces[0]!)) > 0.7));
}

/** Which groups start unfolded, and so live on the picture. On a chest there's a rib or a vertebra in front of nearly everything. */
export function unfolded(found: Found[]): string[] { const has = GROUPS.filter((g) => found.some((f) => groupOf(f.id) === g)); return has.filter((g) => has.length === 1 || (g !== 'Ribs' && (g !== 'Vertebrae' || !has.includes('Organs')))); }
/** Several small bones that touch: worth telling apart, where it's sure enough for that to mean anything. */
export const MANY = new Set(['phalanges', 'metacarpals', 'carpals', 'metatarsals', 'tarsals', 'toes']);
/** Long bones side by side. One cut in two would pass for a break, so leaving two joined is the safer mistake. */
export const SHAFTS = new Set(['metacarpals', 'metatarsals']);
export const CUTS = [0.2, 0.3, 0.4, 0.45, 0.47, 0.48, 0.485, 0.49];
/** Below this it was patchy on the films it was tried on. */
export const UNSURE = 0.85;

/** The part of the body that accounts for most of what was seen, and asks for least that wasn't. */
export function regionOf(found: Found[]): string {
  let best = 'chest', most = -Infinity;
  for (const [id, { has }] of Object.entries(REGIONS)) { const s = found.reduce((t, f) => t + f.size * f.sure * (has.includes(f.id) ? 1 : -0.5), 0) - has.length * 1e-4; if (s > most) [best, most] = [id, s]; }
  return best;
}

// ---- Matching what was seen with where someone points, or with an outline
function inside(p: Pt[], [x, y]: Pt) { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i]!, [c, d] = p[j]!; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on; } return on; }
const holds = (given: Piece, q: Pt) => { const p = given.handles ? curvy(given) : given; return inside(p.points, q) && !p.holes.some((h) => inside(h, q)); };
const boxOf = (p: Pt[]) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const; };
/** What's at a spot, smallest first: a rib before the lung behind it. */
export function hits(found: Found[], q: Pt): Found[] {
  const area = (p: Piece) => { const [a, b, c, d] = boxOf(p.points); return (c - a) * (d - b); };
  return found.flatMap((f) => { const p = f.pieces.find((x) => holds(x, q)); return p ? [{ f, size: area(p) }] : []; }).sort((a, b) => a.size - b.size).map((x) => x.f);
}
/** How much two outlines share, of all they cover between them: 0 to 1. */
export function overlap(a: Piece, b: Piece, n = 40): number {
  const [a0, a1, a2, a3] = boxOf(a.points), [b0, b1, b2, b3] = boxOf(b.points); if (a0 > b2 || b0 > a2 || a1 > b3 || b1 > a3) return 0;
  const x = Math.min(a0, b0), y = Math.min(a1, b1), w = Math.max(a2, b2) - x, h = Math.max(a3, b3) - y; let both = 0, either = 0;
  for (let i = 0; i < n * n; i++) { const q: Pt = [x + (((i % n) + 0.5) / n) * w, y + ((Math.floor(i / n) + 0.5) / n) * h], s = holds(a, q), t = holds(b, q); if (s && t) both++; if (s || t) either++; }
  return either ? both / either : 0;
}
/** What an outline is, going by what was seen there. Only if it was properly sure, and the outline is much the same. */
export function named(points: Pt[], found: Found[]): { name: string; found: Found } | null {
  let best: { name: string; found: Found } | null = null, most = 0.5;
  for (const f of found) if (f.sure >= UNSURE) for (const p of f.pieces) { const o = overlap({ points, holes: [] }, p.handles ? curvy(p) : p); if (o > most) { most = o; best = { found: f, name: f.pieces.length > 1 && MANY.has(f.id) ? NAMES[f.id]![0] : nameOf(f.id, 1) }; } }
  return best;
}
