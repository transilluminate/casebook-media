/**
 * What learners get of an item: its labels in layers, to turn on and off, and each drawn just as it is here. Casebook
 * shows that as it comes, so it needs none of our tools for drawing, joining or following anything.
 */
import { covers } from '../draw/combine.ts';
import { bent } from '../draw/bend.ts';
import { pictureSurface, type Moving, type PictureShape } from '../draw/picture.ts';
import type { Pt } from '../draw/surface.ts';
import { ON_SCAN } from '../draw/svg.ts';
import { resample } from '../draw/track.js';
import type { ClipItem, ImageItem, Item, Node, SignalItem, SignalShape } from '../format/schema.ts';
import { drawn, isCombined, isGroup, labelled, labelsOf, shapesIn, type Drawn, type Label } from '../format/tree.ts';

/** Why Casebook can't show something, if it can't. */
export const whyNot = (i: Item): string => (i.kind === 'signal' ? ((i.source.site === 'ptb-xl' || i.source.figure) && i.media.leads.length === 12 ? '' : 'Casebook only shows 12-lead ECGs, from PTB-XL or open papers') : i.source.figure || TAKES.includes(i.source.site) ? '' : 'Casebook only takes pictures from Radiopaedia, Wikimedia Commons, NC Commons, The POCUS Atlas and open papers');
const TAKES = ['radiopaedia', 'wikimedia-commons', 'nc-commons', 'pocus-atlas'];
/** On an ECG: where it is, as Casebook writes it. `lead` is the first; anything on another says which. Casebook draws these itself, on its strip or its 12-lead. */
type On<T> = T & { lead?: string }; type Box = { from: number; to: number; mv?: [number, number] }; type Beats = { from: number; to: number; label?: string; gaps?: true; times?: number[] };
export interface OnEcg { lead: string; box?: Box; boxes?: On<Box>[]; arrows?: On<{ at: number; label?: string }>[]; beats?: Beats | On<Beats>[] }
export interface Layer { id: string; label: string; marks: { id: string; label: string; describe?: string }[] }
/** Of a clip, one for each frame that plays. */
type Svg = string | string[];
/** drawn.json: the marks as SVG, in the picture's own pixels, of which `view` is the part that's shown. */
export interface Drawing {
  view: [x: number, y: number, width: number, height: number];
  /** Of a clip: its frames are on one sheet, this many across. */ clip?: { frames: number; cols: number; fps: number };
  /** By label. rings: where it is, in fractions of what's shown, to tell if a learner has found it. Still pictures only. */
  marks: Record<string, { svg: Svg; rings?: { points: Pt[]; closed: boolean }[] }>;
  /** By layer: what has no label, so isn't listed, but is still shown. */ loose?: Record<string, Svg>;
}

/** Everything that isn't in a group of its own. */
const REST = { id: 'findings', label: 'Findings' };
/** A labelled group of labels is a heading, so it's a layer. The rest go together in one. In the order they're numbered. */
export function layersOf(item: Pick<Item, 'marks'>): { id: string; label: string; labels: Label[]; shapes: Set<string> }[] {
  const labels = labelsOf(item), top = item.marks as Node[], out = new Map<string, { id: string; label: string; labels: Label[]; shapes: Set<string>; first: number }>();
  const heads = top.filter((n) => isGroup(n) && !isCombined(n) && labelled(n) && !labels.some((l) => l.id === n.id));
  for (const n of top) {
    const head = heads.includes(n), key = head ? n.id : '', inside = new Set(shapesIn([n]).map((s) => s.id)); if (!inside.size) continue;
    const at = out.get(key) ?? { ...(head ? { id: n.id, label: n.label!.trim() } : { ...REST, id: heads.some((h) => h.id === REST.id) ? 'other-findings' : REST.id }), labels: [], shapes: new Set<string>(), first: Infinity }; out.set(key, at);
    for (const l of labels) if (l.shapes.some((s) => inside.has(s.id))) { at.labels.push(l); at.first = Math.min(at.first, l.n); } for (const id of inside) at.shapes.add(id);
  }
  return [...out.values()].sort((a, b) => a.first - b.first);
}
const said = (l: Label) => ({ id: l.id, label: l.label.trim(), ...(l.describe.trim() && { describe: l.describe.trim() }) });

function onEcg(shapes: SignalShape[]): OnEcg {
  const lead = shapes[0]!.lead, on = (s: SignalShape) => (s.lead === lead ? {} : { lead: s.lead }), one = <T extends object>(l: T[]) => l.length === 1 && !('lead' in l[0]!);
  const boxes = shapes.flatMap((s) => (s.shape === 'box' ? [{ ...on(s), from: s.from, to: s.to, ...(s.mv && { mv: s.mv }) }] : [])), arrows = shapes.flatMap((s) => (s.shape === 'arrow' ? [{ ...on(s), at: s.at, ...(s.text && { label: s.text }) }] : []));
  const beats = shapes.flatMap((s) => (s.shape === 'beats' ? [{ ...on(s), from: s.from, to: s.to, ...(s.text && { label: s.text }), ...(s.gaps && { gaps: true as const }), ...(s.times && { times: s.times }) }] : []));
  return { lead, ...(one(boxes) ? { box: boxes[0]! } : boxes.length && { boxes }), ...(arrows.length && { arrows }), ...(beats.length && { beats: one(beats) ? beats[0]! : beats }) };
}
/** An ECG's, and how many shapes have no label, so have no place in Casebook's list. */
export function ecgLayers(item: SignalItem): { layers: (Omit<Layer, 'marks'> & { marks: (Layer['marks'][number] & OnEcg)[] })[]; bare: number } {
  const layers = layersOf(item); return { bare: drawn(item.marks as Node[]).filter((d) => d.n === null).length, layers: layers.filter((l) => l.labels.length).map(({ id, label, labels }) => ({ id, label, marks: labels.map((l) => ({ ...said(l), ...onEcg(l.shapes as SignalShape[]) })) })) };
}

/** A picture's or a clip's layers, in words. */
export const wordsOf = (item: ImageItem | ClipItem): Layer[] => layersOf(item).map(({ id, label, labels }) => ({ id, label, marks: labels.map(said) }));

/** Without what's only there to be taken hold of, and no finer than anyone could see. */
const plain = (svg: string) => svg.replace(/ (?:data-id|class)="[^"]*"/g, '').replace(/<(?:path|circle|rect)\b[^>]*\/>/g, (tag) => (/ fill="(?:none|transparent)"/.test(tag) && !/ stroke="(?!none|transparent)/.test(tag) ? '' : / transform="/.test(tag) ? tag : tag.replace(/(\.\d)\d+/g, '$1')));
/** How big numbers, pins and lines are: as if the picture were shown this many pixels along its longer side. */
const SHOWN = 520;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export function draw(item: ImageItem | ClipItem, moving?: Moving): { drawing: Drawing } {
  const layers = layersOf(item), { width: W, height: H } = item.media, order = layers.flatMap((l) => l.labels), names = Object.keys(ON_SCAN) as (keyof typeof ON_SCAN)[];
  // Numbered as they'll be listed, in the colours they already have.
  const all = (drawn(item.marks as Node[]) as Drawn<PictureShape>[]).map((d) => (d.n === null ? d : { ...d, colour: d.colour ?? names[d.n % (names.length - 1)]!, n: order.findIndex((l) => l.n === d.n) }));
  const [x, y, w, h] = pictureSurface(item, []).view, u = Math.max(w, h) / SHOWN, [from, to] = item.kind === 'clip' ? item.view?.trim ?? [0, item.media.frames - 1] : [0, 0];
  const svg = (of: Drawn<PictureShape>[]): Svg => { const one = (f: number) => plain(pictureSurface(item, of, f, moving).marks({ u, fit: u, chosen: new Set() })); return item.kind === 'image' ? one(0) : Array.from({ length: to - from + 1 }, (_, i) => one(from + i)); };
  const at = ([a, b]: Pt): Pt => [r3((a * W - x) / w), r3((b * H - y) / h)], thin = (p: Pt[], closed: boolean) => (p.length > 48 ? resample(p, 48, closed) as Pt[] : p);
  const rings = (s: PictureShape): { points: Pt[]; closed: boolean }[] => (s.shape === 'point' ? [{ points: [at(s.at)], closed: false }] : s.shape === 'text' || s.shape === 'outline' ? [] : s.shape === 'line' ? [{ points: thin(bent(s, false), false).map(at), closed: false }] : covers(s, W / H).map((p) => ({ points: thin(p[0]!, true).map(at), closed: true })));
  const loose = Object.fromEntries(layers.map((l): [string, Drawn<PictureShape>[]] => [l.id, all.filter((d) => d.n === null && l.shapes.has(d.id))]).filter(([, of]) => of.length).map(([id, of]) => [id, svg(of)]));
  return {
    drawing: { view: [x, y, w, h].map((v) => Math.round(v * 10) / 10) as Drawing['view'], marks: Object.fromEntries(order.map((l) => [l.id, { svg: svg(all.filter((d) => d.owner === l.id)), ...(item.kind === 'image' && { rings: (l.shapes as PictureShape[]).flatMap(rings) }) }])), ...(Object.keys(loose).length && { loose }) },
  };
}
