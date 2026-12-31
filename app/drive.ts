/**
 * The page's side of an assistant's tools (tools.ts): each is done here, with what the open item's editor hands over, so
 * it's seen, kept and undone like anything done by hand. Two ways in: the browser's own assistant, by WebMCP, and one
 * elsewhere on this computer, by way of the server (mcp.ts). One thing at a time, in the order it was asked.
 */
import { REGIONS, UNSURE, nameOf, percent, type Found } from '../draw/anatomy.ts';
import { pictureSurface, type PictureShape } from '../draw/picture.ts';
import { based, isKeyed, isPlaced, whereOf } from '../draw/place.ts';
import { beatsOf, drawPaper, pageOf, signalSurface, xOf, type Layout } from '../draw/signal.ts';
import type { Pt, Surface } from '../draw/surface.ts';
import { itemSchema, problemsIn, type Item, type Node, type Op, type Shape, type Signal } from '../format/schema.ts';
import { all, combine, copy, drawn, edit, find, freshId, group, isCombined, isGroup, labelled, labelsOf, parentOf, place, put, remove, separate, shapesIn, solid, tidy, ungroup } from '../format/tree.ts';
import type { Place } from '../to/casebook.ts';
import { ecgLayers, whyNot } from '../to/learners.ts';
import type { Clip, Span, View } from './clip.ts';
import { joinOf, lengthOf, waysOf } from './Trim.tsx';
import { GifReader } from 'omggif';
import { decode } from '../draw/gif.js';
import { DEMO, addClip, addEcg, clipAnswer, clipBytes, ecgAnswer, ecgStatements, listItems, pictureUrl, tagOf } from './data.ts';
import { TOOLS, listed, type Result } from './tools.ts';

/** What the open item's editor hands over, made anew each time it's drawn. */
export interface Editing {
  item: Item; marks: Node[]; homes: string[]; error: string; desk: Surface<any> | null; signal: Signal | null; clip: Clip | null; frame: number; layouts: { name: string; layout: Layout }[]; layout: number;
  /** What someone's part way through, that a change would spoil. */ busy: string;
  /** What Trace has just suggested. */ offer: { list: unknown[] | null } | null; traceStage: string; xrayStage: string;
  /** Everything the X-ray model found for this part of the body. */ found: Found[] | null; region: string; stuck: boolean;
  after: (next: Node[]) => Item; change: (next: Item) => void; touched: (nodes: Node[], ids: Iterable<string>) => Node[]; choose: (ids: string[]) => void; say: (words: string) => void;
  undo: () => boolean; redo: () => boolean; save: () => Promise<string>; putThere: () => Promise<Place>;
  pick: (tool: 'select' | 'trace' | 'anatomy') => void; trace: (box: { from: Pt; to: Pt }) => Promise<void>; take: (which: number, label?: string, describe?: string) => string;
  adopt: (found: Found[], into: string | null) => string[]; crop: (box: [number, number, number, number] | null) => void; redact: (ids: string[], colour?: string) => Promise<boolean>;
  /** Of a clip: which frames play, or all. */ trim: (frames: Span | null) => void; go: (frame: number) => void; play: (on: boolean) => void; hide: (on: boolean) => void; setLayout: (i: number) => void; redraw: () => void;
}
export interface Adding { news: string; found: { series: { label: string; pictures: { title: string; name: string }[] }[] } | null; picked: string | null; src: string | null; missing: string[]; words: { title: string; alt: string }; look: (link: string) => Promise<void>; pick: (title: string) => Promise<void>; set: (w: { title?: string; alt?: string }) => void }
type Held<T> = { current: T } | null;
/** Filled in by whatever's on the page. */
export const hands: { editor: Held<Editing>; adding: Held<Adding>; library: Held<{ added: (i: Item) => void }> } = { editor: null, adding: null, library: null };

const pause = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
/** Waits for the page to catch up. A hidden tab's timers run slow, so it begins without one. */
async function until<T>(get: () => T | null | undefined | false | '', ms = 10_000, what = 'The page took too long.'): Promise<T> {
  const end = performance.now() + ms; for (let i = 0; ; i++) { const v = get(); if (v) return v; if (performance.now() > end) throw new Error(what); await (i < 40 ? pause() : new Promise((ok) => setTimeout(ok, 40))); }
}
const open = (): Editing => { const e = hands.editor?.current; if (!e) throw new Error('Nothing is open. Use open_item first.'); if (e.error) throw new Error(`It couldn’t be opened: ${e.error}.`); return e; };
/** A clip starts to play once its frames are in, so anything done before then would be lost. */
const ready = (e: Editing) => !!e.error || (!!e.desk && (e.item.kind !== 'clip' || !!e.clip));
/** To change something, not while someone's in the middle of it. */
const mine = (): Editing => { const e = open(); if (e.busy) throw new Error(`Someone is ${e.busy} on the page. Wait for them, or ask.`); return e; };
/** Something done to the editor, and the page drawn again after it. */
const settled = async (work: () => void) => { const was = hands.editor!.current; work(); was.redraw(); await until(() => hands.editor && hands.editor.current !== was); return open(); };
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The tree, a line each. */
const brief = (nodes: Node[], say: (s: any) => string, deep = 0): string => nodes.map((n) => `${'  '.repeat(deep)}- ${n.id}: ${labelled(n) ? `“${n.label!.trim()}”, ` : ''}${n.op ? `${n.op}, ` : ''}${isCombined(n) ? 'combined shape' : isGroup(n) ? 'group' : say(n)}${isGroup(n) && n.children.length ? `\n${brief(n.children, say, deep + 1)}` : ''}`).join('\n');
/** Of something that moves: it's where it's first put, whatever else was said. */
const firstPut = (n: any) => (isPlaced(n) && n.keys && typeof n.keys === 'object' && Object.keys(n.keys).length ? based(n) : n);
const listing = (e: Editing) => (e.marks.length ? `The marks now:\n${brief(e.marks, e.desk!.say)}` : 'There are no marks.');
const known = (e: Editing, ids: string[]) => ids.map((id) => { const n = find(e.marks, id); if (!n) throw new Error(`There is no mark “${id}”. ${listing(e)}`); return n; });
/** Makes a change, if what comes of it is well formed. */
async function make(e: Editing, next: Node[] | Item, words: string, ids?: string[]): Promise<string> {
  const item = Array.isArray(next) ? e.after(next) : next, ok = itemSchema.safeParse({ ...item, marks: tidy(item.marks as Node[]) }); if (!ok.success) throw new Error(`Not done. ${problemsIn(ok.error).slice(0, 8).join('; ')}`);
  await settled(() => { e.change(item); if (ids) e.choose(ids); e.say(`Assistant: ${words}`); }); const now = open(); return `${words}${ids?.length ? ` ids: ${ids.join(', ')}.` : ''}\n${listing(now)}`;
}

// ---- Pictures of it, for an assistant that can't see the page
const jpeg = async (c: HTMLCanvasElement): Promise<{ data: string; type: string }> => { const url = c.toDataURL('image/jpeg', 0.88); return { data: url.slice(url.indexOf(',') + 1), type: 'image/jpeg' }; };
const image = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The picture couldn’t be drawn.')); i.src = src; });
/** Lines at every tenth, or closer on a small part, with the numbers every place is given in. */
function ruled(g: CanvasRenderingContext2D, [x, y, w, h]: readonly number[], W: number, H: number) {
  const step = (span: number) => [0.01, 0.02, 0.05, 0.1].find((s) => span / s <= 11) ?? 0.1; g.font = '700 12px system-ui, sans-serif'; g.textBaseline = 'top';
  const line = (v: number, down: boolean) => { const at = down ? ((v - y!) / h!) * H : ((v - x!) / w!) * W, text = v.toFixed(2); g.lineWidth = 1; g.strokeStyle = 'rgb(0 0 0 / .5)'; g.beginPath(); if (down) { g.moveTo(0, at + 1); g.lineTo(W, at + 1); } else { g.moveTo(at + 1, 0); g.lineTo(at + 1, H); } g.stroke(); g.strokeStyle = 'rgb(0 255 255 / .55)'; g.beginPath(); if (down) { g.moveTo(0, at); g.lineTo(W, at); } else { g.moveTo(at, 0); g.lineTo(at, H); } g.stroke(); const [tx, ty] = down ? [2, at + 2] : [at + 2, 2]; g.fillStyle = 'rgb(0 0 0 / .75)'; g.fillRect(tx - 1, ty - 1, g.measureText(text).width + 3, 14); g.fillStyle = '#0ff'; g.fillText(text, tx, ty); };
  for (const [from, span, down] of [[x!, w!, false], [y!, h!, true]] as const) { const s = step(span); for (let k = Math.ceil(from / s - 1e-6); k * s <= from + span + 1e-6; k++) line(k * s, down); }
}
async function look(a: { area?: [number, number, number, number]; grid?: boolean; marks?: boolean; frame?: number; view?: View; width?: number }): Promise<Result> {
  const add = hands.adding?.current;
  if (add && !hands.editor) { if (!add.src) throw new Error('No picture has been chosen yet.'); const i = await image(add.src), k = Math.min(1, 1000 / i.width), c = Object.assign(document.createElement('canvas'), { width: i.width * k, height: i.height * k }); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height); return { text: 'The picture on the Add a picture page. It isn’t in the library yet.', image: await jpeg(c) }; }
  const e = open(), { item } = e, frame = a.frame ?? e.frame; if (item.kind === 'clip' && frame >= item.media.frames) throw new Error(`It has ${item.media.frames} frames, from 0.`);
  // What can be shown, in the drawing's own units, and the part of it asked for.
  const page = item.kind === 'signal' ? pageOf(e.signal!, item.media.seconds, e.layouts[e.layout]!.layout) : null, [fullW, fullH] = page ? [page.width, page.height] : [(item.media as { width: number }).width, (item.media as { height: number }).height], shown = e.desk!.view;
  const [l, t, r, b] = a.area ?? [shown[0] / fullW, shown[1] / fullH, (shown[0] + shown[2]) / fullW, (shown[1] + shown[3]) / fullH], part = [Math.max(0, l), Math.max(0, t), Math.min(1, r) - Math.max(0, l), Math.min(1, b) - Math.max(0, t)] as const; if (!(part[2] > 0.005 && part[3] > 0.005)) throw new Error('That area is empty. It’s [left, top, right, bottom], fractions from 0 to 1.');
  const box = [part[0] * fullW, part[1] * fullH, part[2] * fullW, part[3] * fullH] as const, k = Math.min((a.width ?? 1000) / box[2], 1600 / box[3]), W = Math.round(box[2] * k), H = Math.round(box[3] * k), c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const clip = e.clip; if (clip) clip.unknown(shapesIn(e.marks) as never).forEach((s) => clip.follow(s));
  const surface = a.marks === false ? null : page ? signalSurface((item as { media: any }).media, drawn(e.marks), e.signal!, e.layouts[e.layout]!.layout) : pictureSurface(item as never, drawn<PictureShape>(e.marks), frame, clip ?? undefined), svg = async (inner: string) => { g.drawImage(await image(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${W}" height="${H}">${inner}</svg>`)}`), 0, 0, W, H); };
  if (page) await svg(drawPaper(page, e.signal!).replaceAll('width="100%" height="100%"', `width="${page.width}" height="${page.height}"`)); else g.drawImage(clip ? clip.picture(a.view ?? 'clip', frame) : await image(pictureUrl(item as never)), box[0], box[1], box[2], box[3], 0, 0, W, H);
  if (surface) await svg(surface.marks({ u: 1 / k, chosen: new Set() })); if (a.grid) ruled(g, part, W, H);
  const numbers = a.marks === false ? [] : drawn(e.marks).filter((m) => m.first).map((m) => `${m.n! + 1} ${m.owner}`);
  const where = `${W} by ${H} pixels, showing [${part[0].toFixed(3)}, ${part[1].toFixed(3)}, ${(part[0] + part[2]).toFixed(3)}, ${(part[1] + part[3]).toFixed(3)}] of the whole ${page ? 'page' : 'picture'}.`;
  // On an ECG, places are in seconds: where each lead is on this picture, to read them off it.
  const leads = page ? `\n${k.toFixed(2)} pixels a mm: 25 mm a second, 10 mm a millivolt. Each lead’s stretch, and where it is in pixels:\n${page.cells.map((q) => `${q.lead}: ${q.from} to ${q.to} s, across ${Math.round((q.x - box[0]) * k)} to ${Math.round((xOf(q, q.to) - box[0]) * k)}, 0 mV at ${Math.round((q.zero - box[1]) * k)} down`).join('\n')}` : '';
  return { text: `${item.title}. ${where}${clip ? ` Frame ${frame} of ${(item.media as { frames: number }).frames}, from 0.` : ''}${numbers.length ? `\nThe numbers on it, by id: ${numbers.join(', ')}.` : ''}${leads}`, image: await jpeg(c) };
}

/** What each does. Args are checked before they get here. */
const DOES: Record<string, (a: any) => Promise<string | Result>> = {
  async list_items() { return (await listItems()).map((i) => `- ${i.id}: ${i.title}. ${i.kind === 'signal' ? 'ECG' : i.kind}, ${count(labelsOf(i).length, 'label')}, ${i.checked ? `checked by ${i.checked.by}` : 'not checked'}`).join('\n') || 'The library is empty.'; },
  async open_item({ id }) {
    if (!id) { location.hash = ''; await until(() => !hands.editor && !hands.adding); return 'The library is showing.'; }
    if (hands.editor?.current.item.id !== id) { if (!(await listItems()).some((i) => i.id === id)) throw new Error(`There is no item “${id}”. list_items has them all.`); location.hash = id; }
    const e = await until(() => { const x = hands.editor?.current; return x && x.item.id === id && ready(x) ? x : null; }); if (e.error) open(); return `Open: ${e.item.title}. ${kindOf(e)} ${listing(e)}`;
  },
  look,
  async read_item() { const e = open(), { media, ...item } = e.item; return JSON.stringify({ about: kindOf(e), ...item, media }, null, 1).replace(/\[\s+(-?[\d.e-]+(?:,\s+-?[\d.e-]+)*)\s+\]/g, (_, n: string) => `[${n.replace(/\s+/g, ' ')}]`); },
  async set_words(w) { const e = mine(); if (!w.title && !w.alt) throw new Error('Give a title, or alt, or both.'); return make(e, { ...e.item, ...w } as Item, 'Changed its words.'); },
  async add_marks({ marks, into, model }) {
    const e = mine(), made = new Set<string>(), to = into && known(e, [into])[0]!; if (to && !isGroup(to) && !labelled(to)) throw new Error(`“${into}” isn’t a group and has no label, so nothing can go in it.`);
    // On a picture, an arrow is a line with a head. Whose it is isn't theirs to say.
    const ready = (given: any): any => { const n = given.shape === 'arrow' && given.points && e.item.kind !== 'signal' ? { heads: 'end', ...given, shape: 'line' } : given, id = n.id ?? freshId(e.marks, n.label ?? (n.heads ? 'arrow' : n.shape), made); made.add(id); return { ...firstPut(n), id, ...(n.shape === 'group' ? { children: (Array.isArray(n.children) ? n.children : []).map(ready) } : { by: { model } }) }; }, nodes = marks.map(ready) as Node[];
    return make(e, put(e.marks, into ?? null, nodes), `Added ${count(nodes.length, 'mark')}.`, nodes.map((n) => n.id));
  },
  async change_mark({ id, set }) {
    const e = mine(), was = known(e, [id])[0]!; if ('id' in set || 'by' in set) throw new Error('An id can’t be changed, nor whose a mark is.');
    if (isKeyed(was) && !('keys' in set) && Object.keys(set).some((k) => k in whereOf(was) || k === 'turn')) throw new Error(`“${id}” moves: it’s put on ${count(Object.keys(was.keys).length, 'frame')} (${Object.keys(was.keys).join(', ')}). Change its keys, or give keys: null as well to keep it in one place.`); if (set.keys === null) set = { ...set, moves: null }; const look = new Set(['label', 'describe', 'colour', 'line', 'fill', 'tissue', 'op', 'frames']), next = edit(e.marks, id, (n) => firstPut(Object.fromEntries(Object.entries({ ...n, ...set }).filter(([, v]) => v !== null))) as Node);
    return make(e, Object.keys(set).some((k) => !look.has(k)) ? e.touched(next, [id]) : next, `Changed ${id}.`, [id]);
  },
  async delete_marks({ ids }) { const e = mine(); known(e, ids); return make(e, remove(e.marks, new Set(ids), e.homes), `Deleted ${count(ids.length, 'mark')}.`, []); },
  async move_marks({ ids, by, scale, turn, flip }) {
    const e = mine(), desk = e.desk!; if (e.item.kind === 'signal') throw new Error('On an ECG, use change_mark, with the lead and times.'); if (!by && !scale && !turn && !flip) throw new Error('Give by, scale, turn or flip.');
    const { width: W, height: H } = e.item.media, shapes = shapesIn(known(e, ids)) as Shape[], b = shapes.map((s) => desk.extent!(s)), about: Pt = [(Math.min(...b.map((x) => x[0])) + Math.max(...b.map((x) => x[2]))) / 2, (Math.min(...b.map((x) => x[1])) + Math.max(...b.map((x) => x[3]))) / 2];
    const next = shapes.reduce((t, s) => { let n: any = s; if (scale) n = desk.sized!(n, scale, about); if (turn) n = desk.turned!(n, turn, about); if (flip) n = desk.flipped!(n, flip === 'across', about); if (by) n = desk.move(n, null, [by[0] * W, by[1] * H]); return edit(t, s.id, () => n); }, e.marks);
    return make(e, e.touched(next, shapes.map((s) => s.id)), `Moved ${count(ids.length, 'mark')}.`, ids);
  },
  async arrange_marks({ ids, how, label }) {
    const e = mine(), nodes = known(e, ids), set = new Set<string>(ids), named = (t: Node[], id: string) => (label ? edit(t, id, (n) => ({ ...n, label }) as Node) : t);
    if (how === 'group') { const g = group(e.marks, set); return make(e, named(g.nodes, g.id), 'Grouped them.', [g.id]); }
    if (how === 'duplicate') { const made = copy(e.marks, set, (s) => { const { by: _, ...rest } = (e.desk!.along ?? ((x: any, by: Pt) => e.desk!.move(x, null, by)))(s, [e.desk!.step * 12, 0]) as Shape; return rest as Shape; }); return make(e, made.nodes, 'Duplicated.', made.ids); }
    if (how === 'ungroup' || how === 'separate') { const n = nodes[0]!; if (ids.length > 1 || !isGroup(n) || !!n.combined !== (how === 'separate')) throw new Error(`Give one ${how === 'separate' ? 'combined shape' : 'group'}.`); return make(e, how === 'separate' ? separate(e.marks, n.id) : ungroup(e.marks, n.id), 'Took it apart.', labelled(n) && how === 'separate' ? [n.id] : n.children.map((c) => c.id)); }
    if (e.item.kind !== 'image') throw new Error('Only on a still picture.'); if (nodes.length < 2 || !nodes.every(solid)) throw new Error('Give two or more areas, boxes, ovals or combined shapes: the first is the one the rest act on.');
    const c = combine(e.marks, ids[0]!, set, how === 'join' ? undefined : how as Op, e.homes); if (c.nodes === e.marks) throw new Error('Those can’t be combined: one is inside another.'); return make(e, named(c.nodes, c.id), 'Made them one shape.', [c.id]);
  },
  async put_marks({ ids, into = null, before = null }) { const e = mine(); known(e, [...ids, ...(into ? [into] : []), ...(before ? [before] : [])]); if (into && !isGroup(find(e.marks, into)!) && !labelled(find(e.marks, into)!)) throw new Error(`“${into}” isn’t a group.`); const next = place(e.marks, new Set(ids), before ? parentOf(e.marks, before)?.id ?? null : into, before, e.homes); return make(e, next, `Moved ${count(ids.length, 'mark')} in the list.`, ids); },
  async trace({ box: [l, t, r, b] }) {
    let e = mine(); if (e.item.kind === 'signal') throw new Error('Not on an ECG. find_beats finds its beats.'); if (!(r > l && b > t)) throw new Error('The box is [left, top, right, bottom].');
    await settled(() => { e.choose([]); e.pick('trace'); e.play(false); }); await until(() => ['ready', 'absent', 'failed'].includes(open().traceStage), 150_000, 'The tracing model is still loading. Try again.');
    e = open(); if (e.traceStage !== 'ready') throw new Error(e.traceStage === 'absent' ? 'The tracing model isn’t on this computer yet. Someone has to press Download on the page.' : 'The tracing model couldn’t start in this browser. Draw it instead.');
    await e.trace({ shape: 'box', from: [l, t], to: [r, b] } as never); await pause(); e = await until(() => { const x = open(); return (!x.offer || x.offer.list) && x; }); const some = e.offer?.list as any[] | null | undefined; if (!some) { e.pick('select'); throw new Error('Nothing was found there. Try a tighter box, or draw it.'); }
    return `${count(some.length, 'outline')}${e.item.kind === 'clip' ? ` on frame ${e.frame}` : ''}, likeliest first. The first is showing on the page. take_outline adds one.\n${some.map((s, i) => { const p = (s.points ?? Object.values(s.keys)[0]) as Pt[], k = (j: 0 | 1, f: (...n: number[]) => number) => f(...p.map((q) => q[j])).toFixed(3); return `${i + 1}: ${p.length} points, from [${k(0, Math.min)}, ${k(1, Math.min)}] to [${k(0, Math.max)}, ${k(1, Math.max)}]`; }).join('\n')}`;
  },
  async take_outline({ which = 1, label, describe }) { const e = open(), some = e.offer?.list; if (!some) throw new Error('There’s nothing to take. Use trace first.'); if (which > some.length) throw new Error(`There are only ${some.length}.`); let id = ''; await settled(() => { id = e.take(which - 1, label, describe); e.say('Assistant: took an outline.'); }); return `Added. id: ${id}.\n${listing(open())}`; },
  async find_anatomy() {
    let e = mine(); if (e.item.kind !== 'image') throw new Error('Only on a still X-ray.');
    if (!e.found) { await settled(() => { e.choose([]); e.pick('anatomy'); }); await until(() => open().found || open().stuck || ['absent', 'failed'].includes(open().xrayStage), 170_000, 'It’s still looking. Try again.'); e = open(); if (!e.found) throw new Error(e.xrayStage === 'absent' ? 'The X-ray model isn’t on this computer yet. Someone has to press Download on the page.' : 'It couldn’t look at this picture.'); await settled(() => open().pick('select')); e = open(); }
    if (!e.found!.length) return 'It knows nothing on this picture. It only knows plain X-rays.';
    return `${e.found!.every((f) => f.sure < UNSURE) ? 'It isn’t sure of any of this: it may not be a plain X-ray.\n' : ''}${REGIONS[e.region]?.name ?? 'X-ray'}. add_anatomy adds them by id.\n${e.found!.map((f) => `- ${f.id}: ${nameOf(f.id, f.pieces.length)}, ${percent(f)}%`).join('\n')}`;
  },
  async add_anatomy({ parts, into = null }) { const e = mine(); if (!e.found) throw new Error('Use find_anatomy first.'); if (into) known(e, [into]); const got = (parts as string[]).map((id) => { const f = e.found!.find((x) => x.id === id); if (!f) throw new Error(`It didn’t find “${id}”. It found ${e.found!.map((x) => x.id).join(', ')}.`); return f; }); let ids: string[] = []; await settled(() => { ids = e.adopt(got, into); e.say(`Assistant: added ${count(got.length, 'part')}.`); }); return `Added. ids: ${ids.join(', ')}.\n${listing(open())}`; },
  async find_beats({ lead, from = 0, to }) { const e = open(); if (e.item.kind !== 'signal') throw new Error('Only on an ECG.'); if (!e.signal!.leads[lead]) throw new Error(`There is no lead ${lead}, only ${e.item.media.leads.join(', ')}.`); const t = beatsOf(e.signal!, lead, from, to ?? e.item.media.seconds); return t.length ? `${count(t.length, 'beat')} on ${lead}, in seconds: ${t.map((x) => x.toFixed(3)).join(', ')}\nBetween them, in ms: ${t.slice(1).map((x, i) => Math.round((x - t[i]!) * 1000)).join(', ')}` : 'No beats found there.'; },
  async crop({ area }) { const e = mine(); if (e.item.kind !== 'image') throw new Error('Only a still picture.'); if (area && !(area[0] >= 0 && area[1] >= 0 && area[2] <= 1 && area[3] <= 1 && area[2] - area[0] > 0.02 && area[3] - area[1] > 0.02)) throw new Error('The area is [left, top, right, bottom], fractions from 0 to 1.'); await settled(() => { e.crop(area); e.say(`Assistant: ${area ? 'cropped it' : 'took the crop off'}.`); }); return area ? 'Cropped. Places are still fractions of the whole picture.' : 'All of it is on show.'; },
  async find_loops() { const e = open(); if (!e.clip) throw new Error('It isn’t a clip.'); const all = waysOf(e.clip); return `${all.length === 1 ? 'Nothing in it repeats.' : 'The best way to go round for each length. Trim with one.'}\n${all.map((w) => `- ${w.name}: [${w.span.join(', ')}], ${lengthOf(e.clip!, w.span)}. ${joinOf(e.clip!, w.span)}.`).join('\n')}`; },
  async trim({ frames }) {
    const e = mine(), clip = e.clip; if (e.item.kind !== 'clip' || !clip) throw new Error('It isn’t a clip.'); const n = clip.frames.length; if (frames && !(frames[0] < frames[1] && frames[1] < n)) throw new Error(`frames is [first, last], from 0 to ${n - 1}.`);
    await settled(() => { e.trim(frames); e.say(`Assistant: ${frames ? 'trimmed it' : 'took the trim off'}.`); }); return frames ? `Trimmed to ${lengthOf(clip, frames)}. ${joinOf(clip, frames)}. Frames are still counted from the start of the whole clip.` : 'All of it plays.';
  },
  async show({ choose, frame, playing, marks, layout }) {
    const e = open(); if (choose) known(e, choose); const i = layout === undefined ? -1 : e.layouts.findIndex((l) => l.name.toLowerCase() === layout.toLowerCase()); if (layout !== undefined && i < 0) throw new Error(`It can be shown as ${e.layouts.map((l) => l.name).join(' or ') || 'one thing only'}.`);
    if (frame !== undefined && (e.item.kind !== 'clip' || frame >= e.item.media.frames)) throw new Error(e.item.kind === 'clip' ? `It has ${e.item.media.frames} frames, from 0.` : 'It isn’t a clip.');
    if (frame !== undefined && e.item.kind === 'clip' && e.item.view?.trim && (frame < e.item.view.trim[0] || frame > e.item.view.trim[1])) throw new Error(`It’s trimmed to frames ${e.item.view.trim.join(' to ')}.`);
    await settled(() => { if (choose) e.choose(choose); if (frame !== undefined) e.go(frame); if (playing !== undefined) e.play(playing); if (marks !== undefined) e.hide(!marks); if (i >= 0) e.setLayout(i); e.say(''); }); return 'Done.';
  },
  async undo() { const e = mine(); let did = false; if (!e.undo()) throw new Error('There’s nothing to undo.'); did = true; await until(() => did && hands.editor!.current !== e); return `Undone.\n${listing(open())}`; },
  async redo() { const e = mine(); if (!e.redo()) throw new Error('There’s nothing to do again.'); await until(() => hands.editor!.current !== e); return `Done again.\n${listing(open())}`; },
  async save() { const e = mine(), wrong = await e.save(); if (wrong) throw new Error(`Not saved. ${wrong}`); return 'Saved.'; },
  async put_in_casebook() {
    const e = mine(), no = whyNot(e.item); if (no) throw new Error(`${no}.`); const p = await e.putThere(), bare = e.item.kind === 'signal' ? ecgLayers(e.item).bare : 0; e.say('Assistant: put it in Casebook.');
    return `It’s in Casebook, in ${p.folder}. A case shows it with: ${tagOf(e.item, p)}\n${p.cases.length ? `Used in ${p.cases.join(', ')}.` : 'No case uses it yet.'}${bare ? ` ${count(bare, 'shape')} without a label ${bare === 1 ? 'was' : 'were'} left out.` : ''} Run pnpm check there.`;
  },
  async start_redact({ ids, colour }) { const e = mine(); if (e.item.kind === 'signal') throw new Error('An ECG can’t be redacted.'); if (!shapesIn(known(e, ids)).every((s) => solid(s) || (s.shape === 'outline' && s.closed))) throw new Error('Only areas, boxes, ovals and combined shapes can be painted over.'); if (!(await e.redact(ids, colour))) throw new Error('The picture couldn’t be opened to redact it.'); return 'It’s showing on the page, painted over. A person has to press Redact for good, or Cancel. Nothing has changed yet. Tell them, and wait.'; },
  async find_ecg({ finding, rate, pr, qrs, qtc, skip = 0 }) {
    const names = await ecgStatements(); if (!finding && !rate && !pr && !qrs && !qtc) return `Findings, and how many ECGs have each:\n${names.map((s) => `${s.code}: ${s.name} (${s.kind}, ${s.count})`).join('\n')}`;
    const code = finding ? names.find((s) => s.code === finding.toUpperCase())?.code : ''; if (code === undefined) throw new Error(`There is no finding “${finding}”. With none given, this lists them.`);
    const a = await ecgAnswer(new URLSearchParams({ code, human: '1', certain: '1', clean: '1', from: String(skip), ...Object.fromEntries(Object.entries({ rate, pr, qrs, qtc }).filter(([, v]) => v).map(([k, v]) => [k, v!.join('-')])) }));
    return `${a.total} checked by a person, certain, and clean.${a.total ? ` From ${skip + 1}:` : ''}\n${a.ecgs.slice(0, 10).map((x) => `- ${x.id}: ${x.age === null ? 'age unknown' : x.age >= 300 ? '90 or over' : x.age}${x.sex ? `, ${x.sex}` : ''}; ${Object.entries(x.measures ?? {}).filter(([, v]) => v !== null).map(([k, v]) => `${k} ${v}`).join(', ')}; says ${Object.keys(x.says).join(', ')}${x.here ? `; in the library as ${x.here}` : ''}`).join('\n')}`;
  },
  async add_ecg({ number }) { const i = await addEcg(number); hands.library!.current.added(i); return DOES['open_item']!({ id: i.id }); },
  async find_clip({ words = '', topic = '', skip = 0 }) {
    const a = await clipAnswer('', '', 0), t = topic && a.topics.find((x) => x.name.toLowerCase() === topic.toLowerCase())?.name, topics = `Topics: ${a.topics.map((x) => `${x.name} (${x.count})`).join('; ')}.`; if (t === undefined) throw new Error(`There is no topic “${topic}”. ${topics}`); if (!words && !t) return topics;
    const f = await clipAnswer(t, words, skip); return `${count(f.total, 'clip')}.${f.total ? ` From ${skip + 1}:` : ` ${topics}`}\n${f.clips.slice(0, 10).map((c) => `- ${c.id}: ${c.title}. ${c.topic}. ${c.says.slice(0, 300)}${c.says.length > 300 ? '…' : ''} By ${c.author || 'someone find_clip can’t tell: its page says, at ' + c.page}${c.here ? `. In the library as ${c.here}` : ''}`).join('\n')}`;
  },
  async see_clip({ clip }) {
    const g = decode(GifReader, await clipBytes(clip)), n = Math.min(6, g.frames.length), cols = Math.min(3, n), k = Math.min(1, 520 / g.w), w = Math.round(g.w * k), h = Math.round(g.h * k), sheet = Object.assign(document.createElement('canvas'), { width: cols * w, height: Math.ceil(n / cols) * h }), c = sheet.getContext('2d')!, one = Object.assign(document.createElement('canvas'), { width: g.w, height: g.h }), at = Array.from({ length: n }, (_, i) => Math.floor((i * g.frames.length) / n));
    at.forEach((f, i) => { one.getContext('2d')!.putImageData(new ImageData(g.frames[f] as Uint8ClampedArray<ArrayBuffer>, g.w, g.h), 0, 0); c.drawImage(one, (i % cols) * w, Math.floor(i / cols) * h, w, h); });
    return { text: `${g.w} by ${g.h} pixels, ${g.frames.length} frames at ${g.fps} a second. Shown, ${cols} across: frames ${at.join(', ')}.`, image: await jpeg(sheet) };
  },
  async add_clip({ clip, contributor = '' }) { const i = await addClip(clip, contributor); hands.library!.current.added(i); return DOES['open_item']!({ id: i.id }); },
  async start_adding_picture({ link, which, title, alt }) {
    location.hash = 'add'; await until(() => hands.adding); await hands.adding!.current.look(link); await pause(); const now = () => hands.adding!.current, done = () => until(() => !/…$/.test(now().news) && now(), 60_000, 'It’s still looking.'); let a = await done();
    if (which) { const p = a.found?.series.flatMap((s) => s.pictures).find((x) => x.title === which || x.name === which); if (!p) throw new Error(`There is no picture called “${which}” there.`); await a.pick(p.title); await pause(); a = await done(); }
    if (title || alt) { a.set({ ...(title && { title }), ...(alt && { alt }) }); await until(() => (!title || now().words.title === title) && (!alt || now().words.alt === alt)); a = now(); }
    if (!a.picked) return a.found ? `Several pictures are there. Say which:\n${a.found.series.map((s) => `${s.label || 'Pictures'}:\n${s.pictures.map((p) => `- ${p.title}`).join('\n')}`).join('\n')}` : `No picture could be fetched. ${a.news} A person can paste one in on the page.`;
    return `It’s on the Add a picture page. look shows it. Title: ${a.words.title || 'none'}. Interpretation: ${a.words.alt || 'none'}.${a.missing.length ? ` Still wanted: ${a.missing.join(', ')}.` : ''} A person has to confirm it has nothing that identifies a patient, then press Add. Tell them, and wait.`;
  },
};
const kindOf = (e: Editing) => e.item.kind === 'signal' ? `An ECG: ${e.item.media.seconds} seconds of ${e.item.media.leads.join(', ')}. Shown as ${e.layouts[e.layout]?.name ?? 'rows'}.` : e.item.kind === 'clip' ? `A clip: ${e.item.media.width} by ${e.item.media.height} pixels, ${e.item.media.frames} frames at ${e.item.media.fps} a second.${e.item.view?.trim ? ` Trimmed: only frames ${e.item.view.trim.join(' to ')} play, over and over.` : ''}` : `A still picture: ${e.item.media.width} by ${e.item.media.height} pixels.`;

let last: Promise<unknown> = Promise.resolve();
/** Does one, once whatever was asked before it is done. Never throws: what went wrong is the answer. */
export function call(name: string, args: unknown): Promise<Result> {
  const now = last.then(async (): Promise<Result> => {
    try {
      const t = TOOLS.find((x) => x.name === name), a = t?.input.safeParse(args ?? {}); if (!t || !a) throw new Error(`There is no tool called ${name}.`); if (!a.success) throw new Error(`Not understood. ${problemsIn(a.error as never).join('; ').replaceAll('item: ', '')}. ${name} takes ${Object.keys(t.input.shape).join(', ') || 'nothing'}.`);
      // The page may only just have been opened, and what's on it still on its way.
      if (!['list_items', 'open_item'].includes(name) && !['', 'add', 'ecg', 'clip'].includes(location.hash.slice(1))) await until(() => { const x = hands.editor?.current; return x && ready(x); }, 8000).catch(() => undefined);
      if (t.served && DEMO) throw new Error('The demo page can’t do that.'); const r = await DOES[name]!(a.data); return typeof r === 'string' ? { text: r } : r;
    } catch (e) { return { text: (e as Error).message, wrong: true }; }
  }); last = now; return now;
}

/** Opens both ways in. */
export function drivable() {
  const hot = import.meta.hot; if (hot) {
    const here = () => { if (document.visibilityState === 'visible' || !said) { said = true; hot.send('media:here', {}); } }; let said = false;
    hot.on('media:call', async ({ id, name, args }: { id: number; name: string; args: unknown }) => { hot.send('media:done', { id, ...(await call(name, args)) }); });
    here(); addEventListener('focus', here); document.addEventListener('visibilitychange', here); hot.on('vite:ws:connect', () => { said = false; here(); });
  }
  // The browser's own assistant can see the page, so it isn't given pictures of it.
  const page = (document as { modelContext?: { registerTool: (t: object) => unknown } }).modelContext;
  if (page?.registerTool) for (const t of TOOLS.filter((x) => !x.pictures && !(x.served && DEMO))) { const { annotations: { readOnlyHint, openWorldHint }, ...rest } = listed(t); void Promise.resolve(page.registerTool({ ...rest, annotations: { readOnlyHint, untrustedContentHint: openWorldHint }, execute: async (args: unknown) => { const r = await call(t.name, args); if (r.wrong) throw new Error(r.text); return r.text; } })).catch((e: Error) => console.warn('Casebook Media:', e.message)); }
}
