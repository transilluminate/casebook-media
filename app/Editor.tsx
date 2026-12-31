/** One item, and everything that can be done to it. */
import { ArrowDown, Check, Circle, Bone, Group as GroupIcon, Ungroup, Copy, Crop, Eye, EyeOff, CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, Diamond, Lasso, LockOpen, MapPin, MousePointer2, MoveUpRight, Pipette, Redo2, RotateCcw, RotateCw, Save, Scissors, Spline, Square, Undo2, Activity, WandSparkles, EyeClosed, SquaresIntersect, SquaresSubtract, SquaresUnite, SquareSplitHorizontal, Type } from 'lucide-preact';
import { toChildArray, type ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { itemSchema, problemsIn, type ImageItem, type Item, type Node, type Op, type Shape, type Signal } from '../format/schema.ts';
import { all, combine, copy, paste, does, drawn, edit, find, freshId, group, isCombined, isGroup, labelled, move, parentOf, pathTo, place, put, remove, separate, settle, shapesIn, shift, solid, tidy as tidied, ungroup, wholeOf, type Drawn } from '../format/tree.ts';
import { Details } from './Details.tsx';
import { Menu, Segmented, slides, type Section } from 'casebook-core';
import { Tree } from './Tree.tsx';
import { drawPaper, layoutsOf, pageOf, signalSurface } from '../draw/signal.ts';
import { contentOf } from '../draw/film.ts';
import { cropSurface, pictureSurface, redactSurface, type PictureShape } from '../draw/picture.ts';
import { shared } from '../draw/combine.ts';
import { FOUND_BY, HOMES, MAP, REGIONS, UNSURE, adopt, areaOf, both, groupOf, homeOf, hits, lines, nameOf, named, overlap, partOf, percent, placed, regionOf, sent, unclaimed, unfolded, type Found, type Line } from '../draw/anatomy.ts';
import { bent } from '../draw/bend.ts';
import { based, isKeyed, isOn, isPlaced, stopped } from '../draw/place.ts';
import type { Plays, Pt, Surface, ToolId } from '../draw/surface.ts';
import { ON_PAPER, ON_SCAN, colourOf } from '../draw/svg.ts';
import { Bar } from './App.tsx';
import { Spinner, useLinger } from './Busy.tsx';
import { ViewPop } from './ViewPop.tsx';
import { Clip, type Span, type View } from './clip.ts';
import { Anatomy } from './Anatomy.tsx';
import { Fetching, saying } from './Fetching.tsx';
import { hands, type Editing } from './drive.ts';
import { DEMO, keepDetected, loadBytes, loadDetected, loadSignal, loadTracks, pictureUrl, putInCasebook, redactClip, redactPicture, saveItem } from './data.ts';
import { colourAt, colourRound, painted } from './redact.ts';
import { About } from './About.tsx';
import { bake } from './bake.ts';
import { useNoSwipe } from './swipe.ts';
import { motionReduced, settings as reader } from './settings.ts';
import { CLOSEST, FURTHEST, Stage, type Swap } from './Stage.tsx';
import { Timeline } from './Timeline.tsx';
import { Trim } from './Trim.tsx';
import * as tracer from './tracer.ts';

const TOOLS: Record<ToolId, { name: string; key: string; Icon: typeof Square; hint: string }> = {
  select: { name: 'Select', key: 'V', Icon: MousePointer2, hint: '' },
  trace: { name: 'Trace', key: 'W', Icon: WandSparkles, hint: 'Drag a box round it.' },
  anatomy: { name: 'Anatomy', key: 'N', Icon: Bone, hint: 'Click a bone or organ to add it. Normal anatomy only: check each one.' },
  box: { name: 'Box', key: 'B', Icon: Square, hint: 'Drag, or click two corners.' },
  area: { name: 'Area', key: 'D', Icon: Lasso, hint: 'Draw round it, or click corner to corner.' },
  line: { name: 'Line', key: 'L', Icon: Spline, hint: 'Draw along it, or click point to point.' },
  ellipse: { name: 'Oval', key: 'O', Icon: Circle, hint: 'Drag, or click two corners.' },
  point: { name: 'Point', key: 'P', Icon: MapPin, hint: 'Click the spot.' },
  pointer: { name: 'Arrow', key: 'A', Icon: MoveUpRight, hint: 'Drag to what it points at.' },
  text: { name: 'Text', key: 'T', Icon: Type, hint: 'Click where it goes, or some that’s there to change it.' },
  arrow: { name: 'Arrow', key: 'A', Icon: ArrowDown, hint: 'Click a beat.' },
  beats: { name: 'Beat detection', key: 'E', Icon: Activity, hint: 'Click a lead, or drag along part of one.' },
};
const WHY = 'Needs a one-off download. Pictures stay on this computer.', WHY_XRAY = 'Plain X-rays only. Needs a one-off download. Pictures stay on this computer.';
/** These go on until you stop, since they come in numbers and one click does it. The rest hand you back to Select, to adjust them. */
const AGAIN = new Set<ToolId>(['point', 'arrow']);
/** Tools of a kind sit together. */
const GROUPS: ToolId[][] = [['select'], ['anatomy', 'trace'], ['area', 'line'], ['box', 'ellipse', 'point', 'arrow', 'beats'], ['pointer', 'text']];
const DRAWS = new Set<ToolId>(['trace', 'area', 'line', 'box', 'ellipse', 'point', 'pointer', 'text', 'arrow', 'beats']);
/** On a clip, what a shape does as it plays; and to begin with, one that's just been drawn. */
const PLAYS: Record<Plays, string> = { bend: 'Follows and bends', whole: 'Follows in one piece', still: 'Where I put it', stay: 'Stays still' }, FIRST: Record<'drawn' | 'arrow' | 'put' | 'text', Plays> = { drawn: 'bend', arrow: 'still', put: 'still', text: 'stay' };
const sortOf = (s: { shape: string }): keyof typeof FIRST => (s.shape === 'text' ? 'text' : isPlaced(s) ? 'put' : 'heads' in s && s.heads ? 'arrow' : 'drawn');
/** What went wrong, or is going on, stays up. The rest has its moment. */
const LASTS = /^(Not|That|Nothing|Following|Tracing|Redacting)/;
/** What anyone looking has just seen happen is only said to those who can't. */
const PLAIN = /^(Undone|Done again|Deleted|Added|Copied|Saved|Discarded|Redacted|All of it|Tracing|Tip|.*\b(edge|corner|[Pp]oint \d+|handle (before|after) it)\b)/;
/** What a shape does with those before it, as buttons. */
const OPS: [Op | undefined, string, typeof Square][] = [[undefined, 'Join', SquaresUnite], ['cut', 'Cut out', SquaresSubtract], ['overlap', 'Overlap', SquaresIntersect]];
/** Tools whose shapes can be part of a combined one. */
const SOLIDS = new Set<ToolId>(['area', 'box', 'ellipse', 'trace']);
/** What's being traced: the box it was asked for with, and, for an assistant to choose from, what came back. */
interface Offer { box: any; list: unknown[] | null }
/** What else the last trace could have been, while it's still as it was traced. */
interface Tries { id: string; list: any[]; at: number }
/** What a mark is called, where one's spoken of. */
const titleOf = (n: Node) => n.label?.trim() || (n.shape === 'group' ? 'the combined shape' : n.shape === 'ellipse' ? 'the oval' : 'heads' in n && n.heads ? 'the arrow' : `the ${n.shape}`);
const flip = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** A box round some points, with a little to spare. */
const roundOf = (p: Pt[]) => { const k = (i: 0 | 1, f: (...n: number[]) => number) => f(...p.map((q) => q[i])), pad = 0.01; return { shape: 'box', from: [Math.max(0, k(0, Math.min) - pad), Math.max(0, k(1, Math.min) - pad)], to: [Math.min(1, k(0, Math.max) + pad), Math.min(1, k(1, Math.max) + pad)] }; };
/** One point of an outline, or its handles, or one beat. */
const POINT = /^b?\d+[<>]?$/;
const CROP = new Set(['crop']), NONE: ReadonlySet<string> = new Set();
/** The shape's new outline, with the label and look it had. */
const redrawn = (was: Node, now: object): Node => { const { id, label, describe, tissue, colour, line, fill, op } = was, frames = 'frames' in was ? was.frames : undefined; return { ...Object.fromEntries(Object.entries({ label, describe, tissue, colour, line, fill, op, frames }).filter(([, v]) => v !== undefined)), ...now, id } as Node; };
/** What drew it isn't all there is to it once someone has moved it. */
const byHand = (s: Shape): Shape => (s.by && !s.by.edited ? { ...s, by: { ...s.by, edited: true } } : s);
/** The tree with some shapes as they're about to be. */
const swapped = (marks: Node[], shapes: Swap): Node[] => [...shapes].reduce((t, [id, s]) => edit(t, id, () => s as Node), marks);
/** Notes that they were changed by hand, and whatever's in them. */
const touched = (marks: Node[], ids: Iterable<string>): Node[] => [...ids].reduce((t, id) => { const n = find(t, id); return n ? all([n]).reduce((u, x) => (isGroup(x) ? u : edit(u, x.id, (y) => byHand(y as Shape))), t) : t; }, marks);
/** What's been copied, to paste here or on another item, and how many times it has been. */
let copied: { nodes: Node[]; from: string; times: number } | null = null;
/** Work not yet saved, by item, so going to look at something else doesn't lose it. */
export const drafts = new Map<string, Item>();

export function Editor({ start, onSaved }: { start: Item; onSaved: (i: Item) => void }) {
  const [item, setItem] = useState(drafts.get(start.id) ?? start), [saved, setSaved] = useState(start), [past, setPast] = useState<{ item: Item; key: string }[]>([]), [future, setFuture] = useState<Item[]>([]);
  const [tool, setTool] = useState<ToolId>('select'), [chosen, setChosen] = useState<string[]>([]), [grip, setGrip] = useState<string | null>(null), [lit, setLit] = useState<string | null>(null), [folds, setFolds] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState(''), [zoom, setZoom] = useState(1), [layout, setLayout] = useState(0), [hidden, setHidden] = useState(false), settings = reader.use();
  const [signal, setSignal] = useState<Signal | null>(null), [clip, setClip] = useState<Clip | null>(null), [error, setError] = useState('');
  const [wanted, setFrame] = useState(0), [playing, setPlaying] = useState(false), [view, setView] = useState<View>('clip'), [gain, setGain] = useState(0), [mix, setMix] = useState(0), [, redraw] = useState(0);
  const [offer, setOffer] = useState<Offer | null>(null), [tries, setTries] = useState<Tries | null>(null), asked = useRef(0), blocks = useRef(false), [model, setModel] = useState(tracer.tracing.now), [xray, setXray] = useState(tracer.naming.now), [region, setRegion] = useState(''), [usually, setUsually] = useState(FIRST);
  /** While some shapes are being painted out of the picture for good: which, in what colour, and the one being pointed at. And while something's being clicked round. */
  const [redacting, setRedacting] = useState<{ shapes: PictureShape[]; ids: string[]; round: string; colour: string } | null>(null), [trying, setTrying] = useState<string | null>(null), [clicking, setClicking] = useState(false);
  /** The shape showing its points, not the box round it. And what's out of sight or out of reach while working, by id. */
  const [pointsOf, setPointsOf] = useState<string | null>(null), [off, setOff] = useState<ReadonlySet<string>>(NONE), [locks, setLocks] = useState<ReadonlySet<string>>(NONE), [writing, setWriting] = useState<{ id: string | null; shape: any } | null>(null), [menu, setMenu] = useState<{ at: [number, number]; keyed: boolean; spot: Pt | null; id: string | null } | null>(null), show = useRef<((box: [number, number, number, number] | null) => void) | null>(null);
  useNoSwipe();
  /** While it's being cropped: the part to keep. */
  const [crop, setCrop] = useState<Extract<PictureShape, { shape: 'box' }> | null>(null);
  /** Of a clip: while it's being trimmed, the frames to keep; and those that play, which are all it seems to have. */
  const [cut, setCut] = useState<Span | null>(null), [ghost, setGhost] = useState(true), trim = item.kind === 'clip' ? item.view?.trim ?? null : null, count = item.kind === 'clip' ? item.media.frames : 1, [first, last] = cut ?? trim ?? [0, count - 1], frame = Math.max(first, Math.min(last, wanted));
  if (clip) clip.trim = trim;
  useEffect(() => { if (!message || LASTS.test(message)) return; const id = setTimeout(() => setMessage(''), 6000); return () => clearTimeout(id); }, [message]);
  const drop = () => { asked.current++; setOffer(null); setTries(null); };
  const marks = item.marks as Node[], list = useMemo(() => drawn(marks), [marks]), dirty = item !== saved, paper = item.kind === 'signal';

  useEffect(() => {
    const oops = (e: Error) => setError(e.message);
    if (start.kind === 'signal') loadSignal(start).then(setSignal, oops);
    if (start.kind === 'clip') Promise.all([loadBytes(start), loadTracks(start)]).then(([b, t]) => { setClip(new Clip(start, b, t)); setPlaying(!motionReduced()); }).catch(oops);
  }, []);

  // ---- Changing it, and changing your mind
  const withMarks = (next: Node[]): Item => ({ ...item, checked: null, marks: settle(next) }) as Item;
  /** key: typing, or nudging one thing over and over, is undone in one go. */
  const change = (next: Item, key = '') => { setPast((p) => (key && p.at(-1)?.key === key ? p : [...p.slice(-99), { item, key }])); setFuture([]); setItem(next); setMessage(''); drop(); };
  const forget = () => { setPast((p) => (p.length ? [...p.slice(0, -1), { ...p.at(-1)!, key: '' }] : p)); };
  const swap = (work: (n: Node) => Node, ids: Iterable<string>, key = '') => change(withMarks([...ids].reduce((t, id) => edit(t, id, work), marks)), key);
  const undo = () => { const was = past.at(-1); if (!was || redacting) return; setFuture((f) => [item, ...f]); setPast((p) => p.slice(0, -1)); setItem(was.item); setCrop(null); setCut(null); drop(); setGrip(null); setMessage('Undone.'); };
  const redo = () => { const next = future[0]; if (!next || redacting) return; setPast((p) => [...p, { item, key: '' }]); setFuture((f) => f.slice(1)); setItem(next); drop(); setGrip(null); setMessage('Done again.'); };
  // An undo can take away what was chosen.
  const picked = useMemo(() => chosen.map((id) => find(marks, id)).filter((n) => n !== undefined), [chosen, marks]), one = picked.length === 1 ? picked[0]! : null;
  /** The one shape chosen, if it's just that; and every shape chosen, on its own or in a group. */
  const shape: Shape | null = one && !isGroup(one) ? one : null, live = shape?.id ?? null, inside = useMemo(() => new Set(shapesIn(picked).map((s) => s.id)), [picked]);
  /** The combined shape chosen, or that what's chosen is a part of; and the outermost, for what can't be part of one. */
  const still = item.kind === 'image', whole = one && (isCombined(one) ? one : wholeOf(marks, one.id)), beside = one && (pathTo(marks, one.id).find(isCombined) ?? one);
  /** Everything under what's hidden or locked. */
  const under = (ids: ReadonlySet<string>) => new Set([...ids].flatMap((id) => all([find(marks, id)].filter((n) => n !== undefined)).map((n) => n.id))), unseen = useMemo(() => under(off), [off, marks]), locked = useMemo(() => under(locks), [locks, marks]), stuckFast = [...inside].some((id) => locked.has(id));
  /** Where what's drawn next goes: the combined shape, group or label chosen, or the group that what's chosen is in. */
  const into = whole && SOLIDS.has(tool) ? whole : beside && !isCombined(beside) && (isGroup(beside) || labelled(beside)) ? beside : beside && (parentOf(marks, beside.id) ?? null);

  // ---- The surface: how this kind of thing is drawn on
  const layouts = item.kind === 'signal' ? layoutsOf(item.media.leads) : [], plan = layouts[layout]?.layout;
  const surface = useCallback((swap?: Swap): Surface<any> => {
    if (redacting && item.kind !== 'signal') return redactSurface(item, clip ? redacting.shapes.map((s) => clip.solid(s, frame)) : redacting.shapes, trying ?? redacting.colour);
    if (crop && item.kind === 'image') return cropSurface(item, (swap?.get('crop') ?? crop) as PictureShape);
    const seen = (hidden ? [] : (swap ? drawn(swapped(marks, swap)) : list).filter((d) => !unseen.has(d.id) && d.id !== writing?.id)) as Drawn<any>[];
    return item.kind === 'signal' ? signalSurface(item.media, seen, signal!, plan!) : pictureSurface(item, seen, frame, clip ?? undefined, mix);
  }, [list, signal, plan, frame, clip, mix, hidden, unseen, writing?.id, item, crop, redacting, trying, clip && clip.unknown(shapesIn(marks) as never).length]);
  const ready = item.kind === 'image' || (item.kind === 'signal' ? !!signal : !!clip), desk = ready ? surface() : null;
  // The demo is one page with nothing to ask, so it can't trace or name.
  // Anatomy only knows plain X-rays, so it isn't offered on what says it's something else.
  const tools = (desk?.tools ?? []).filter((t) => (t !== 'trace' && t !== 'anatomy') || (!DEMO && (t === 'trace' || !/\b(ECG|CT|MRI|ultrasound)\b/i.test(item.title))));

  // ---- A clip: playing it, and following what's changed through it
  // Stopped as it's told to: later, and one more tick could undo the frame just chosen.
  useLayoutEffect(() => {
    if (!playing || !clip) return;
    let then = performance.now(), t = frame, id = 0;
    const tick = (now: number) => { t = first + ((t - first + (Math.max(0, now - then) / 1000) * clip.fps) % (last - first + 1)); then = now; setFrame(Math.floor(t)); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);
  }, [playing, clip, first, last]);
  useEffect(() => {
    if (!clip) return;
    const todo = clip.unknown(shapesIn(marks) as never); if (!todo.length) return;
    // The page can do nothing else meanwhile, so if it'll be long, that's said first.
    if ((blocks.current = clip.lengthy(todo))) setMessage('Following…');
    // A moment for the words to show, and for a run of nudges to finish.
    const id = setTimeout(() => { todo.forEach((s) => clip.follow(s)); if (blocks.current) setMessage(''); blocks.current = false; redraw((n) => n + 1); }, 120); return () => clearTimeout(id);
  }, [marks, clip, String(trim)]);
  const go = (f: number) => { if (!clip) return; setPlaying(false); setFrame(f); };
  /** On or back a frame. The last leads into the first, as it does playing. */
  const stepFrame = (by: number) => go(first + ((frame - first + by + (last - first + 1)) % (last - first + 1)));
  const startTrim = () => { if (!clip) return; choose([]); setTool('select'); setMessage(''); setCut(trim ?? clip.loops.rounds[0] ?? [0, count - 1]); setPlaying(!motionReduced()); };
  const trimTo = (s: Span | null) => {
    if (item.kind !== 'clip') return; const { view: was, ...bare } = item, { trim: _, ...rest } = was ?? {}, next = s && (s[0] > 0 || s[1] < count - 1) ? s : null; if (String(next) === String(trim)) return;
    const view = { ...rest, ...(next && { trim: next }) }; change({ ...bare, ...(Object.keys(view).length && { view }) } as Item);
  };
  const doneTrim = () => { const s = cut; setCut(null); if (s) trimTo(s); };

  // ---- Tracing: a box in, outlines out, for someone to take or leave
  useEffect(() => tracer.tracing.listen(setModel), []);
  useEffect(drop, [frame, view]);
  /** The picture as it's being looked at. */
  const looking = (): tracer.Seen => {
    const [x, y, w, h] = desk!.view.map(Math.round) as [number, number, number, number];
    return { key: clip ? `${item.id}/${view}/${view === 'clip' || view === 'near' ? frame : ''}` : `${item.id}/${still ? item.media.sha256.slice(0, 12) : ''}/${desk!.view.join()}`, aspect: w / h, picture: async () => createImageBitmap(clip ? clip.picture(view, frame) : await (await fetch(pictureUrl(item as ImageItem))).blob(), x, y, w, h) };
  };
  useEffect(() => { if (tool === 'trace' && model.stage === 'ready' && desk && !playing) tracer.see(looking()).catch(() => undefined); }, [tool, model.stage, !desk, playing, frame, view]);
  /** From fractions of what's on show to fractions of the whole picture, as kept. */
  const bendsOnWhole = (h: number[]) => { const [, , w, ht] = (item.kind !== 'signal' && item.view?.crop) || [0, 0, 1, 1]; return h.map((v, i) => Math.round(v * (i % 2 ? ht! : w!) * 1e5) / 1e5); };
  const onWhole = (p: Pt[]): Pt[] => { const [x, y, w, h] = (item.kind !== 'signal' && item.view?.crop) || [0, 0, 1, 1], r = (v: number) => Math.round(v * 1e4) / 1e4; return p.map(([a, b]) => [r(x! + a * w!), r(y! + b * h!)]); };
  /** What's in a box, outlined and added there and then; or to `into`, in its place. ask: only suggested, for an assistant to choose from. */
  const trace = async (box: any, into: string | null = null, ask = false) => {
    if (!desk || item.kind === 'signal') return; if (into) setTool('select');
    const crop = item.view?.crop ?? [0, 0, 1, 1], at = ([x, y]: Pt): Pt => [(x - crop[0]!) / crop[2]!, (y - crop[1]!) / crop[3]!], id = ++asked.current, picture = looking();
    setTries(null); setOffer({ box, list: null }); setMessage('Tracing…');
    try {
      if (!(await tracer.tracing.awake()) || id !== asked.current) { if (id === asked.current) { setOffer(null); setMessage(''); setTool('trace'); } return; }
      const found = await tracer.trace(picture, [...at(box.from), ...at(box.to)], !!clip); if (id !== asked.current) return;
      const by = { model: 'SAM 2.1' }, some = found.map(({ points, handles }) => { const p = onWhole(points); return clip ? { by, shape: 'outline', closed: true, moves: 'bend', keys: { [frame]: p } } : { by, shape: 'area', points: p, smooth: true, ...(handles && { handles: Object.fromEntries(handles.map((h, i) => [i, bendsOnWhole(h)])) }) }; });
      // Redoing an outline: what's most like it comes first.
      const was = into && (find(marks, into) as any); if (was?.shape === 'area' && !clip) { const like = new Map(some.map((s: any) => [s, overlap({ points: bent(s, true), holes: [] }, { points: bent(was, true), holes: [] })])); some.sort((a, b) => like.get(b)! - like.get(a)!); }
      if (!some.length) { setOffer(null); setMessage('Nothing found. Try a tighter box, or Area.'); return; }
      if (ask) { setOffer({ box, list: some }); setMessage(''); return; }
      const made = into ? (swap((n) => redrawn(n, some[0]!), [into]), into) : latest.current.draw(some[0], latest.current.nameFor(some[0])); setOffer(null); setGrip(null); setMessage('Added.'); if (some.length > 1) setTries({ id: made, list: some, at: 0 });
    } catch (e) { console.warn('Casebook Media:', (e as Error).message); if (id === asked.current) { setOffer(null); setMessage('That didn’t work. Try again.'); } }
  };
  /** The next of what it could have been, in the same place. Its name goes with it, if that was only a guess. */
  const another = () => {
    if (!tries) return; const at = (tries.at + 1) % tries.list.length, was = nameFor(tries.list[tries.at]), name = nameFor(tries.list[at]);
    swap((n) => { const { label, ...next } = redrawn(n, tries.list[at]); const now = (label ?? '') === was ? name : label; return { ...next, ...(now && { label: now }) } as Node; }, [tries.id], `another ${tries.id}`); setGrip(null); setTries({ ...tries, at });
  };

  // ---- Naming: what the X-ray model sees on this picture. Trace knows it too, once it's been looked at.
  useEffect(() => tracer.naming.listen(setXray), []);
  const wide = item.kind === 'signal' ? 1 : item.media.width / item.media.height;
  const [seen, setSeen] = useState<{ looks: string[]; found: Found[]; guess: string } | null>(null), [checked, setChecked] = useState(!still || DEMO), [stuck, setStuck] = useState(false), [open, setOpen] = useState(false), [least, setLeast] = useState(50), [spot, setSpot] = useState<string[]>([]), [row, setRow] = useState<string | null>(null);
  // In fractions of the whole picture, so it holds good however it's cropped. A new crop is looked at too, meanwhile keeping what there is.
  const here = still && desk && !crop && !redacting ? desk.view.join() : '', known = seen?.found ?? null, looked = !checked || !!seen?.looks.includes(here);
  // What was found last time is kept beside the item, so it's here at once, and the model isn't even woken.
  useEffect(() => { if (checked) return; loadDetected(item).then((d) => { if (d) { setSeen(d); setRegion((r) => r || d.guess); } }, (e: Error) => console.warn('Casebook Media:', e.message)).finally(() => setChecked(true)); }, []);
  useEffect(() => { if (!looked && (tool === 'anatomy' || (tool === 'trace' && still && model.stage === 'ready' && !DEMO))) void tracer.naming.start(); }, [tool, model.stage, looked]);
  useEffect(() => {
    if (xray.stage !== 'ready' || !here || looked || stuck || (tool !== 'anatomy' && tool !== 'trace')) return; let off = false; const on = [...((item.kind === 'image' && item.view?.crop) || [0, 0, 1, 1])];
    tracer.nameParts(looking()).then((now) => { if (off) return; const found = both(seen?.found ?? [], placed(now, on)), guess = regionOf(now), next = { looks: [...(seen?.looks ?? []), here], found, guess }; setSeen(next); setRegion((r) => r || guess); if (!DEMO) keepDetected(item, next, FOUND_BY).catch((e: Error) => console.warn('Casebook Media:', e.message)); }, () => { if (!off) setStuck(true); });
    return () => { off = true; };
  }, [xray.stage, here, tool, stuck, looked]);
  const inRegion = useMemo(() => (known ? REGIONS[region]?.has.map((id) => known.find((f) => f.id === id)).filter((f) => f !== undefined) ?? [] : []), [known, region]);
  const left = useMemo(() => (open ? unclaimed(marks, inRegion, wide) : []), [inRegion, marks, open]), picks = left.filter((f) => percent(f) >= least);
  /** Everything marked, and in its place there, everything found. Ribs start folded away, and pieces of one thing. */
  const rows = lines(marks, picks), usual = useMemo(() => unfolded(inRegion), [inRegion]);
  const isOpen = (key: string) => folds[key] ?? (key.startsWith('part ') ? false : !open || !key.startsWith('home ') || usual.includes(key.slice(5)));
  // Only what's unfolded is on the picture: on a chest there's a rib in front of nearly everything.
  const showing = picks.filter((f) => isOpen(`home ${groupOf(f.id)}`)), below = tool === 'anatomy' ? spot.map((id) => picks.find((f) => f.id === id)).filter((f) => f !== undefined) : [], hot = row ? picks.find((f) => f.id === row) : below[0];
  /** Where what's found goes, if someone has chosen a group of their own for it. */
  const shelf = one && pathTo(marks, one.id).findLast((n) => isGroup(n) && !HOMES.includes(n.id) && !partOf(n)) || null;
  const at = (q: Pt | null) => { const m = item.kind === 'image' ? item.media : null, next = q && m ? hits(showing, [q[0] / m.width, q[1] / m.height]).map((f) => f.id) : []; setSpot((was) => (String(was) === String(next) ? was : next)); return next; };
  /** Shows what's in one, by its line's key: that's how folds are kept. */
  const unfold = (id: string) => { const look = (l: Line[]): string | undefined => { for (const x of l) { const k = x.node?.id === id ? x.key : look(x.lines); if (k) return k; } return undefined; }, k = look(rows); if (k) setFolds((f) => ({ ...f, [k]: true })); };
  /** Whether marks would become one shape with another, rather than share its label or its group. */
  const merges = (to: Node, what: Node[]) => still && [to, ...what].every((n) => solid(n) && !HOMES.includes(n.id));
  /** How marks would go in something: joined to a shape, or put in a group or with a label. Null if they can't. */
  const takes = (to: Node, what: Node[]) => ((!isGroup(to) || isCombined(to)) && merges(to, what) ? 'join' : !isCombined(to) && (isGroup(to) || labelled(to)) ? 'in' : null);
  /** Dragged somewhere else in the list: what's marked, or something found, which is added there. */
  const dropped = (what: string[] | Found, into: string | null, before: string | null) => {
    const got = Array.isArray(what) ? { nodes: marks, ids: what } : adopt(marks, [what], null), ids = new Set(got.ids), to = into && find(marks, into), home = into && !before && HOMES.includes(into);
    const next = home ? (!Array.isArray(what) && into === homeOf(what.id) ? got.nodes : sent(got.nodes, ids, into)) : to && !isGroup(to) && merges(to, got.ids.map((id) => find(got.nodes, id)!)) ? combine(got.nodes, to.id, ids, undefined, HOMES).nodes : place(got.nodes, ids, into, before, HOMES);
    if (into) { unfold(into); if (home) setFolds((f) => ({ ...f, [`home ${into[0]!.toUpperCase()}${into.slice(1)}`]: true })); } if (JSON.stringify(next) !== JSON.stringify(marks)) { change(withMarks(next)); setRow(null); } setChosen(got.ids); setGrip(null);
  };
  const add = (f: Found[]) => {
    const { nodes, ids } = adopt(marks, f, shelf?.id ?? null); setSpot([]); setRow(null); change(withMarks(nodes)); setHidden(false);
    // Not chosen: with a dozen ribs to go through, the list keeps its room and its place.
    if (!shelf) setChosen([]); setGrip(null); setMessage(`Added ${ids.length === 1 ? nameOf(f[0]!.id, f[0]!.pieces.length) : ids.length}.`);
  };
  const ghosts = useMemo(() => (open ? picks.filter((f) => f === hot || (tool === 'anatomy' && showing.includes(f))).flatMap((f) => f.pieces.map((p) => ({ shape: areaOf(p), hot: f === hot, faint: true }))) : []), [showing.map((f) => f.id).join(), hot?.id, tool, open, known]);

  /** What Trace has just outlined, if the X-ray model knows it. */
  function nameFor(s: any): string { return s.shape === 'area' && known ? named(bent(s, true), known)?.name ?? '' : ''; }

  // ---- Cropping: only what's shown changes. The file, and where the marks are on it, stay as they are.
  const cropBox = ([x, y, w, h]: readonly number[]) => ({ id: 'crop', shape: 'box' as const, from: [r4(x!), r4(y!)] as Pt, to: [r4(x! + w!), r4(y! + h!)] as Pt });
  // ---- Painting something out of it, for good: any shape that encloses it, in a colour from the picture. The file itself is changed, and nothing keeps what was there.
  const plate = useRef<ImageData | null>(null), pixels = () => (clip ? clip.picture('clip', frame).getContext('2d')!.getImageData(0, 0, clip.w, clip.h) : plate.current!), pickAt = (q: Pt) => (item.kind === 'signal' ? '#000000' : colourAt(pixels(), [q[0] / item.media.width, q[1] / item.media.height]));
  const startRedact = async (ids = chosen, nodes = picked, first?: string) => {
    if (item.kind === 'signal' || !desk) return false; const shapes = shapesIn(nodes) as PictureShape[]; setTool('select'); setGrip(null); setTrying(null); if (clip) setView('clip');
    try { const c = clip ? null : await painted(pictureUrl(item as ImageItem), [], '#000000'); plate.current = c && c.getContext('2d')!.getImageData(0, 0, c.width, c.height); const round = colourRound(pixels(), clip ? shapes.map((s) => clip.solid(s, frame)) : shapes); setMessage(''); setRedacting({ shapes, ids, round, colour: first ?? round }); return true; } catch { setMessage('Couldn’t open the picture to redact it.'); return false; }
  };
  const doneRedact = async () => {
    if (item.kind === 'signal' || !redacting) return; const { shapes, ids, colour } = redacting; setTrying(null); setMessage('Redacting…');
    try {
      // A clip can take a second or two: long enough to need telling.
      if (item.kind === 'clip') {
        const bare = clip!; await new Promise((ok) => setTimeout(ok, 60)); const bytes = bare.painted(shapes, colour), url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(new Blob([bytes as BlobPart])); });
        const sent = line.current.catch(() => undefined).then(() => redactClip(item.id, url.slice(url.indexOf(',') + 1))); line.current = sent; const { media, derived } = await sent; setClip(new Clip(item, bytes, null, bare)); return finish(<T extends Item>(i: T): T => { const { derived: _, ...rest } = i as T & { derived?: unknown }; return { ...rest, ...(derived && { derived }), media, checked: null } as unknown as T; });
      }
      const c = await painted(pictureUrl(item), shapes, colour); if (c.width !== item.media.width || c.height !== item.media.height) throw new Error('size');
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, item.media.file.endsWith('.png') ? 'image/png' : 'image/jpeg', 0.95)), url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(blob!); });
      // After whatever's still being saved, which has the picture as it was. Then undo goes back through the marks, never to that.
      const sent = line.current.catch(() => undefined).then(() => redactPicture(item.id, url.slice(url.indexOf(',') + 1))); line.current = sent;
      const media = await sent; finish(<T extends Item>(i: T): T => ({ ...i, checked: null, media }));
    } catch (e) { console.warn('Casebook Media:', (e as Error).message); setMessage('That didn’t work. The picture is as it was.'); }
    function finish(now: <T extends Item>(i: T) => T) {
      setItem(now({ ...item, marks: settle(remove(marks, new Set(ids), HOMES)) } as Item)); setSaved(now(saved)); setPast((p) => [...p.map((x) => ({ ...x, item: now(x.item) })), { item: now(item), key: '' }]); setFuture([]); onSaved(now(saved)); setRedacting(null); choose([]); setMessage('Redacted.');
    }
  };
  const startCrop = async () => {
    if (item.kind !== 'image') return; const now = item.view?.crop, first = cropBox(now ?? [0, 0, 1, 1]); setTool('select'); choose([]); setMessage(''); setCrop(first); if (now) return;
    // A plain border is found and left out to begin with.
    try {
      const b = await createImageBitmap(await (await fetch(pictureUrl(item))).blob()), s = Math.min(1, 600 / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * s), height: Math.round(b.height * s) }), g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(b, 0, 0, c.width, c.height); const part = contentOf(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (part) setCrop((x) => (x === first ? cropBox(part) : x));
    } catch { /* Then it's the whole picture, to drag in by hand. */ }
  };
  const doneCrop = () => {
    if (!crop) return; const [a, b] = [crop.from, crop.to]; setCrop(null); setGrip(null); cropTo([a[0], a[1], b[0], b[1]]);
  };
  const cropTo = ([l, t, r, b]: [number, number, number, number]) => {
    if (item.kind !== 'image') return; const all = r - l > 0.995 && b - t > 0.995, { crop: was, ...rest } = item.view ?? {}, next = all ? undefined : [r4(l), r4(t), r4(r - l), r4(b - t)] as [number, number, number, number]; if (String(was) === String(next)) return;
    const { view: _, ...bare } = item, view = { ...rest, ...(next && { crop: next }) }; change({ ...bare, ...(Object.keys(view).length && { view }) } as Item);
  };

  // ---- What the stage and the panel ask for
  const choose = (ids: string[], g: string | null = null) => { drop(); if (ids.length !== 1 || ids[0] !== pointsOf) setPointsOf(null); setChosen(ids); setGrip(g); if (ids.length) setPlaying(false); forget(); };
  /** One more, or if it's chosen already, one less. Parts of a combined shape are only chosen with others of the same: next to nothing can be done to both. */
  const toggle = (id: string) => { const of = wholeOf(marks, id)?.id; choose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...picked.filter((n) => wholeOf(marks, n.id)?.id === of).map((n) => n.id), id]); };
  /** Shapes changed by hand. */
  const reshape = (shapes: Swap, key = '') => change(withMarks(touched(swapped(marks, shapes), shapes.keys())), key);
  const set = (s: unknown, key = '') => live && reshape(new Map([[live, s]]), key);
  /** The label's the first thing wanted, so the keyboard goes there. */
  const nameIt = () => setTimeout(() => { const i = (document.getElementById('mark-text') ?? document.getElementById('mark-label')) as HTMLInputElement | null; i?.focus(); i?.select(); });
  /** Its points shown, to pull about one at a time, or the box round it again. A box or an oval is made into points first. */
  const editPoints = () => { const s = live && !stuckFast && desk?.pointed?.(shape); if (!s) return; if (s !== shape) set(s); setPointsOf(live); setGrip(null); };
  const canPoint = !!live && shape!.shape !== 'line' && !(shape!.shape === 'outline' && !shape!.closed) && !!desk?.pointed?.(shape), onPoints = !!live && pointsOf === live;
  /** The box all of some shapes fit in. */
  const extentOf = (ids: string[]): [number, number, number, number] | null => { const e = ids.map((id) => desk?.extent?.(find(marks, id))).filter((x) => x !== undefined); return e.length ? [Math.min(...e.map((x) => x[0])), Math.min(...e.map((x) => x[1])), Math.max(...e.map((x) => x[2])), Math.max(...e.map((x) => x[3]))] : null; };
  /** Turns or flips all that's chosen, about the middle of it all. */
  const reform = (work: (s: any, about?: Pt) => unknown) => { const ids = [...inside], e = ids.length > 1 ? extentOf(ids) : null; reshape(new Map(ids.map((id) => [id, work(find(marks, id), e ? [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2] : undefined)]))); };
  const copyChosen = () => { const ids = new Set(chosen); copied = { nodes: all(marks).filter((n) => ids.has(n.id) && !pathTo(marks, n.id).slice(0, -1).some((o) => ids.has(o.id))), from: item.id, times: 0 }; setMessage('Copied.'); };
  /** So far from where it was, on every frame if it moves. */
  const along = (s: any, by: Pt): any => desk!.along?.(s, by) ?? desk!.move(s, null, by);
  /** A little along from where they were, so they can be told apart; or, from the menu, with their middle where that was opened. */
  const pasteHere = (spot: Pt | null = null) => {
    if (!copied || !desk) return; let off = 0; if (copied.from === item.id && !spot) off = desk.step * 12 * ++copied.times; let by: Pt = [off, off];
    if (spot && desk.extent) { try { const e = shapesIn(copied.nodes).map((s) => desk.extent!(s)), mid = (a: 0 | 1) => (Math.min(...e.map((x) => x[a])) + Math.max(...e.map((x) => x[a + 2]!))) / 2; by = [spot[0] - mid(0), spot[1] - mid(1)]; } catch { /* From an ECG: it's turned away below. */ } }
    const made = paste(marks, copied.nodes, (s) => { const { by: _, ...was } = s, { frames, ...bare } = was as Shape & { frames?: Span }, kept = (copied!.from === item.id ? was : bare) as Shape, rest = still && isKeyed(kept) ? stopped(kept) : kept; return (by[0] || by[1] ? along(rest, by) : rest) as Shape; }), next = withMarks(made.nodes);
    // A shape from a clip or an ECG may mean nothing here.
    if (!itemSchema.safeParse({ ...next, title: 'x', alt: 'x', marks: tidied(next.marks) }).success) return setMessage('That can’t go on this one.'); change(next); choose(made.ids);
  };
  /** Several moved, or with Alt held, copies of them. */
  const moved = (shapes: Swap, another: boolean) => { if (!another) return reshape(shapes); const to = new Map(all([...shapes.values()] as Node[]).map((n) => [n.id, n])), made = copy(marks, new Set(chosen), (s) => { const went = to.get(s.id), a = went && desk?.middle?.(s), b = went && desk?.middle?.(went), { by: _, ...rest } = (a && b && 'keys' in s && s.keys ? along(s, [b[0] - a[0], b[1] - a[1]]) : went ?? s) as Shape; return rest as Shape; }); change(withMarks(made.nodes)); choose(made.ids); };
  /** What a shape on its own is over, or under, and so could be made one with. Not one thing the X-ray model found with another: those overlap by nature. */
  const partner = useMemo(() => {
    if (!still || !one || !solid(one) || (isGroup(one) && !one.combined) || wholeOf(marks, one.id)) return null; const each = shapesIn(marks), me = one as Shape;
    const best = each.filter((n) => n.id !== me.id && solid(n) && !unseen.has(n.id) && !(('by' in n && n.by) && me.by)).map((n) => ({ n, much: shared(me, n, wide) + 0.3 * shared(n, me, wide) })).filter((x) => x.much > 0.01).sort((a, b) => b.much - a.much)[0]?.n; if (!best) return null;
    const [base, top] = each.indexOf(best) < each.findIndex((n) => n.id === me.id) ? [best, one] : [one, best]; return { with: best, base, top };
  }, [one, marks, still, wide, unseen]);
  /** The upper one joined to the one under it, cut out of it, or laid over it. A piece cut out is what's then chosen, since it may want moving. */
  const mergeTwo = (op?: Op) => { if (!partner) return; const next = combine(marks, partner.base.id, new Set([partner.top.id]), op, HOMES); unfold(next.id); change(withMarks(next.nodes)); choose([op ? partner.top.id : next.id]); };
  /** One shape of all that's chosen: the first, and what the others do to it. */
  const canMerge = still && picked.length > 1 && picked.every((n) => solid(n) && !HOMES.includes(n.id) && !wholeOf(marks, n.id)), inWhole = picked.length > 0 && picked.every((n) => wholeOf(marks, n.id));
  /** The first part has nothing before it to be cut out of or laid over. */
  const canDo = inWhole && picked.every((n) => wholeOf(marks, n.id)!.children[0] !== n);
  const merge = (op?: Op) => { const first = picked[0]!; unfold(first.id); const next = combine(marks, first.id, new Set(chosen), op, HOMES); unfold(next.id); change(withMarks(next.nodes)); choose([next.id]); };
  /** A group taken as one shape, and back. */
  const asOne = () => { if (one) change(withMarks(edit(marks, one.id, (g) => ({ ...g, combined: true }) as Node))); };
  const apartAgain = () => { if (!isCombined(one!)) return; const ids = one!.children.map((c) => c.id); change(withMarks(separate(marks, one!.id))); choose(labelled(one!) ? [one!.id] : ids); };
  const draw = (s: any, name = '') => {
    // An arrow goes where it's put, unless it's told to follow: what it points at is often too quick, or too faint, to be followed. So do an oval, a box and a point.
    const sort = sortOf(s); s = desk?.playing?.(s, usually[sort]) ?? s;
    const word = name || (s.heads ? 'arrow' : s.shape === 'outline' ? (s.closed ? 'area' : 'line') : s.shape), node = { ...s, id: freshId(marks, word), ...(name && { label: name }) } as Node;
    change(withMarks(put(marks, into?.id ?? null, [node]))); setChosen([node.id]);
    setGrip(null); if (!AGAIN.has(tool)) setTool('select'); if ((sort === 'arrow' || sort === 'put') && s.moves === 'still') setMessage('Step to another frame and move it there.'); return node.id;
  };
  const latest = useRef({ draw, nameFor }); latest.current = { draw, nameFor };
  // ---- Text: typed where it goes. Nothing's kept till there's something to keep, and some with nothing left in it goes.
  const write = (was: any, id: string | null = null) => { const s = desk?.now?.(was) ?? was; if (id) { if (locked.has(id)) return; choose([id]); } else setChosen([]); const had = !id && (shapesIn(marks).findLast((n) => n.shape === 'text') as { size: number } | undefined); setMessage(''); setWriting({ id, shape: had ? { ...s, size: had.size } : s }); };
  const written = (words: string) => {
    if (!writing) return; const { id, shape: s } = writing, text = words.replace(/[ \t]+$/gm, '').trim(); setWriting(null); setTool('select');
    if (!id) { if (text) draw(desk!.move({ ...s, text }, null, [0, 0])); } else if (!text) { change(withMarks(remove(marks, new Set([id]), HOMES))); setChosen([]); } else if (text !== s.text) { const now = { ...find(marks, id), text } as any; reshape(new Map([[id, now.keys ? now : desk!.move(now, null, [0, 0])]])); }
  };
  const pick = (t: ToolId) => { setCrop(null); setCut(null); setRedacting(null); setTool(t); setMessage(''); drop(); if (t === 'trace') void tracer.tracing.start(); if (t === 'anatomy') { setOpen(true); setStuck(false); if (!shelf) choose([]); } if (t !== 'select') { setPlaying(false); setMix(0); setHidden(false); } };
  const nudge = (dx: number, dy: number, far = false) => { if (!desk) return; const by = desk.step * (far ? 10 : 1); if (crop) return setCrop(desk.move(crop, grip, [dx * by, dy * by])); if (!inside.size) return; if (stuckFast) return setMessage('It’s locked.'); if (absent) return setMessage('It isn’t on this frame.'); setPlaying(false); reshape(new Map([...inside].map((id) => [id, desk.move(find(marks, id), live ? grip : null, [dx * by, dy * by])])), `nudge ${[...inside]} ${grip} ${frame}`); };
  /** On a clip, the frames what's chosen is there for: all of them, unless it's been told. Null if they don't agree. */
  const movers = clip ? [...inside].map((id) => find(marks, id) as PictureShape & { frames?: Span }) : [], framesOf = (s: { frames?: Span | undefined }): Span => s.frames ?? [0, count - 1], there: Span | null = movers.length && movers.every((s) => String(framesOf(s)) === String(framesOf(movers[0]!))) ? framesOf(movers[0]!) : null, absent = movers.length > 0 && !movers.some((s) => isOn(s, frame));
  const showOn = ([a, b]: Span, key = '') => { if (stuckFast) return setMessage('It’s locked.'); change(withMarks([...inside].reduce((t, id) => edit(t, id, (n) => { const { frames: _, ...rest } = n as Shape & { frames?: Span }; return { ...rest, ...((a > 0 || b < count - 1) && { frames: [a, b] }) } as Node; }), marks)), key); };
  const removeChosen = () => { if (!chosen.length) return; if (stuckFast) return setMessage('It’s locked.'); change(withMarks(remove(marks, new Set(chosen), HOMES))); setChosen([]); setGrip(null); setMessage(clip ? 'Gone from every frame.' : 'Deleted.'); };
  const duplicate = () => { if (!picked.length || !desk) return; const made = copy(marks, new Set(chosen), (s) => { const { by: _, ...rest } = along(s, [desk.step * 12, 0]) as Shape; return rest as Shape; }); change(withMarks(made.nodes)); setChosen(made.ids); setGrip(null); };
  const together = () => { if (!picked.length || inWhole) return; const g = group(marks, new Set(chosen)); change(withMarks(g.nodes)); choose([g.id]); nameIt(); };
  const apart = () => { if (!one || !isGroup(one)) return; if (isCombined(one)) return apartAgain(); const ids = one.children.map((c) => c.id); change(withMarks(ungroup(marks, one.id))); choose(ids); };
  /** Somewhere for what's chosen, or drawn, or clicked next. */
  const newGroup = () => { const id = freshId(marks, 'group'); change(withMarks([...marks, { id, shape: 'group', children: [] }])); choose([id]); nameIt(); };
  const give = (to: string | null | 'new') => (to === 'new' ? together() : change(withMarks(move(marks, new Set(chosen), to))));
  const dropPoint = () => { if (!live || !grip) return; const s = desk?.dropPoint?.(shape, grip); if (s) { set(s); setGrip(null); } else setMessage(kind === 'beats' ? 'That’s the last beat.' : 'It needs the points it has left.'); };

  /** Halfway to the next one, for anyone who hasn't found that a double-click does it. */
  const addNext = () => {
    if (!live || !desk || !grip) return; const mine = desk.grips(shape, { points: true }).filter((g) => /\d$/.test(g.id)), k = mine.findIndex((g) => g.id === grip.replace(/[<>]$/, '')), a = mine[k], b = mine[k + 1] ?? (kind === 'line' || kind === 'beats' ? mine[k - 1] : mine[0]); if (!a || !b) return;
    const middle: Pt = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
    // The edge bows away from the straight line between them, so look a little further each time.
    for (const far of [1, 2, 4, 8, 16]) { const s = desk.addPoint?.(shape, middle, desk.step * far); if (s) return void set(s); }
    setMessage(kind === 'beats' ? 'No room for another beat there.' : 'No room for another point there.');
  };

  /** As it will be kept, or what stops it. */
  const tidy = (): Item | string => { const ok = itemSchema.safeParse({ ...item, marks: tidied(marks) }); return ok.success ? ok.data : problemsIn(ok.error)[0]!; };
  const save = async () => {
    const next = tidy(); if (typeof next === 'string') return setMessage(`Not saved: ${next}.`);
    if (await keep(next)) setMessage(DEMO ? 'Saved in this browser.' : 'Saved.');
  };
  /** One at a time, in order. Work can go on meanwhile, so only what was sent counts as saved. */
  const line = useRef<Promise<unknown>>(Promise.resolve()), failed = useRef<Item | null>(null);
  const keep = (next: Item): Promise<boolean> => {
    const was = item; setItem(next);
    const sent = line.current.then(async () => {
      try { await saveItem(next, clip && next.kind === 'clip' ? clip.export(next) : null); if ([next, was].includes(drafts.get(next.id)!)) drafts.delete(next.id); setSaved(next); onSaved(next); return true; }
      catch (e) { failed.current = next; setMessage(`Not saved: ${(e as Error).message}.`); return false; }
    });
    line.current = sent; return sent;
  };
  /** Casebook is given what's on disk, so it's saved first. */
  const putThere = async () => { const next = dirty ? tidy() : saved; if (typeof next === 'string') throw new Error(next); if (dirty && !(await keep(next))) throw new Error('It couldn’t be saved first'); return putInCasebook(next.id, await bake(next, clip)); };
  // ---- Kept as you go, once there's a pause: not mid-word, and not mid-drag
  const auto = useRef<(leaving?: boolean) => void>(() => undefined);
  auto.current = (leaving) => {
    if (!dirty || failed.current === item || (!leaving && (document.activeElement?.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea') || document.querySelector('[data-busy]')))) return;
    const next = tidy(); if (typeof next !== 'string') void keep(next);
  };
  useEffect(() => { if (!dirty) return; const id = setInterval(() => auto.current(), 1200); return () => clearInterval(id); }, [item, saved]);
  useEffect(() => () => auto.current(true), []);
  const copyOut = async () => { const next = tidy(); if (typeof next === 'string') return setMessage(`Not copied: ${next}.`); try { await navigator.clipboard.writeText(JSON.stringify({ id: next.id, checked: next.checked, marks: next.marks })); setMessage('The marks are copied. Paste them wherever you like.'); } catch { setMessage('This browser wouldn’t let the page copy.'); } };

  /** In steps that always come back to 100%. */
  const closer = (yes: boolean) => { const z = 1.5 ** (yes ? Math.floor(Math.log(zoom) / Math.log(1.5) + 1.01) : Math.ceil(Math.log(zoom) / Math.log(1.5) - 1.01)); return Math.max(FURTHEST, Math.min(CLOSEST, z)); };

  // ---- Keys
  const onPoint = !!live && POINT.test(grip ?? '');
  /** Round the points or edges of what's chosen, for the arrow keys to move one, then back to all of it. */
  const step = (by: 1 | -1) => { const s = crop ?? shape; if (!s || !desk || (!crop && stuckFast)) return; const all = [null, ...desk.grips(s, { grip, points: true })], g = all[(all.findIndex((x) => (x?.id ?? null) === grip) + by + all.length) % all.length]; if (!crop) { choose(chosen, g?.id ?? null); if (g && POINT.test(g.id)) setPointsOf(live); } else setGrip(g?.id ?? null); setMessage(g ? `${g.name}.` : 'All of it.'); };
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const t = e.target as HTMLElement, typing = t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select'), mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (document.querySelector('dialog[open]') || e.defaultPrevented) return;
    if (mod && k === 's') { e.preventDefault(); void save(); return; }
    if (typing) return;
    // A Mac has no key for the menu, and its browsers don't open it for this one.
    if ((k === 'contextmenu' || (k === 'f10' && e.shiftKey)) && !crop && !redacting) { const by = t.closest('.stage__sheet') ? document.querySelector('.stage__marks .chosen') ?? t : t.closest('.row'); if (by) { e.preventDefault(); t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); } return; }
    if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
    if (redacting && k !== 'escape') return;
    if (mod && k === 'a' && !crop && !cut) { e.preventDefault(); choose(marks.filter((n) => !unseen.has(n.id) && !locked.has(n.id)).map((n) => n.id)); return; }
    if (mod && (k === 'c' || k === 'x') && picked.length && !crop && !getSelection()?.toString()) { e.preventDefault(); copyChosen(); if (k === 'x') removeChosen(); return; }
    if (mod && k === 'v' && copied && !crop && !cut) { e.preventDefault(); pasteHere(); return; }
    if (mod && k === 'd' && picked.length) { e.preventDefault(); duplicate(); return; }
    if (mod && k === 'g' && picked.length) { e.preventDefault(); (e.shiftKey ? apart : together)(); return; }
    if (mod) return;
    const arrow = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, Pt>)[k];
    // On a clip, the arrow keys are for its frames, wherever the keyboard is unless it's on something with a use for them. With Alt, they move what's chosen.
    if (arrow && clip && !t.closest('input, [role=slider], [role=menu]') && !t.closest('.row')?.querySelector('.row__fold')) {
      if (e.altKey) { if (inside.size && !cut) { e.preventDefault(); nudge(...arrow, e.shiftKey); } return; }
      if (arrow[0]) { e.preventDefault(); stepFrame(arrow[0]); return; }
      const set = t.closest('.row') || !shape || !('keys' in shape) || !shape.keys ? [] : Object.keys(shape.keys).map(Number).filter((f) => f >= first && f <= last), to = arrow[1] > 0 ? set.find((f) => f > frame) ?? set[0] : set.findLast((f) => f < frame) ?? set.at(-1); if (to !== undefined) { e.preventDefault(); go(to); } return;
    }
    if (e.altKey) return;
    if (e.shiftKey && (e.code === 'Digit1' || e.code === 'Digit2') && desk) { e.preventDefault(); show.current?.(e.code === 'Digit2' && !crop ? extentOf([...inside]) : null); return; }
    if (k === 'escape') { if (redacting) setRedacting(null); else if (cut) setCut(null); else if (crop) { setCrop(null); setGrip(null); } else if (offer) { drop(); setMessage('Discarded.'); } else if (tool !== 'select') pick('select'); else if (pointsOf) { setPointsOf(null); setGrip(null); } else { const up = one && wholeOf(marks, one.id); choose(up ? [up.id] : []); } return; }
    if (arrow && t.closest('.stage__sheet') && (inside.size || crop)) { e.preventDefault(); nudge(...arrow, e.shiftKey); return; }
    if ((k === '[' || k === ']') && t.closest('.stage__sheet')) { e.preventDefault(); step(k === ']' ? 1 : -1); return; }
    if ((k === 'delete' || k === 'backspace') && picked.length && !crop && !redacting) { e.preventDefault(); if (onPoint) dropPoint(); else removeChosen(); return; }
    if (k === 'enter' && t.closest('.stage__sheet') && DRAWS.has(tool) && !offer && !fetching && desk) { e.preventDefault(); if (tool === 'text') return write(desk.start(tool)); if (tool === 'trace' && kind === 'box' && live && !stuckFast) return void trace(desk.now?.(shape) ?? shape, live); draw(desk.start(tool)); if (tool === 'trace') { setTool('trace'); setMessage('Move the box, then press Enter.'); } return; }
    if (k === 'enter' && kind === 'text' && !crop && t.closest('.stage__sheet')) { e.preventDefault(); write(shape, live); return; }
    if (k === 'enter' && one && !crop && t.closest('.stage__sheet')) { e.preventDefault(); document.getElementById('mark-label')?.focus(); return; }
    if (k === ' ' && clip && (t.closest('.stage__sheet, [role=slider]') || t === document.body)) { e.preventDefault(); setPlaying(!playing); return; }
    if ((crop || cut) && k === 'enter' && t.closest('.stage__sheet, [role=slider]')) { e.preventDefault(); if (cut) doneTrim(); else doneCrop(); return; }
    if (!reader.get().shortcuts) return;
    if (clip && (k === ',' || k === '.')) return stepFrame(k === ',' ? -1 : 1);
    if (k === '+' || k === '=' || k === '-' || k === '0') return setZoom(k === '0' ? 1 : closer(k !== '-'));
    const pressed = tools.find((x) => TOOLS[x].key.toLowerCase() === k); if (pressed) pick(pressed);
  };
  useEffect(() => { const k = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { const leave = (e: BeforeUnloadEvent) => { if (drafts.size) e.preventDefault(); }; addEventListener('beforeunload', leave); return () => removeEventListener('beforeunload', leave); }, []);

  // ---- For an assistant: the same things, by name (drive.ts)
  const hand = useRef<Editing>(null!); hand.current = {
    item, marks, homes: HOMES, error, desk, signal, clip, frame, layouts, layout, busy: writing ? 'typing on the picture' : cut ? 'trimming it' : crop ? 'cropping it' : redacting ? 'deciding whether to redact something' : '', offer, traceStage: model.stage, xrayStage: xray.stage, found: known && inRegion, region, stuck,
    after: withMarks, change, touched, choose, say: setMessage, redraw: () => redraw((n) => n + 1), pick, go, play: setPlaying, hide: setHidden, setLayout, trace: (box) => trace(box, null, true),
    undo: () => { if (!past.length || redacting) return false; undo(); return true; }, redo: () => { if (!future.length || redacting) return false; redo(); return true; },
    save: async () => { const next = tidy(); if (typeof next === 'string') return next; return (await keep(next)) ? '' : 'It’s on the page why.'; }, putThere,
    take: (i, label, describe) => { const s = offer!.list![i] as any; return draw({ ...s, ...(describe && { describe }) }, label ?? nameFor(s)); },
    adopt: (f, to) => { const { nodes, ids } = adopt(marks, f, to); change(withMarks(nodes)); setHidden(false); return ids; }, crop: (box) => cropTo(box ?? [0, 0, 1, 1]), trim: trimTo, redact: (ids, colour) => { const nodes = ids.map((id) => find(marks, id)!); choose(ids); return startRedact(ids, nodes, colour); },
  };
  useEffect(() => { hands.editor = hand; return () => { if (hands.editor === hand) hands.editor = null; }; }, []);

  // Kept as it's made, not on the way out: there may be no way out to catch.
  if (dirty) drafts.set(item.id, item); else drafts.delete(item.id);

  const kind: string = shape?.shape ?? '', canHide = onPoint && desk?.hidePoint && !inWhole, corner = onPoint ? desk?.corner?.(shape, grip!) ?? null : null;
  const some = offer?.list, fetching = !offer && ((tool === 'trace' && model.stage !== 'ready') || (tool === 'anatomy' && xray.stage !== 'ready' && checked && !known)), helper = tool === 'anatomy' ? tracer.naming : tracer.tracing;
  const working = tool === 'anatomy' && !known && !stuck && !fetching && checked, hint = message || (fetching && saying(tool === 'anatomy' ? xray : model, tool === 'anatomy' ? WHY_XRAY : WHY)) || (tool === 'anatomy' && (!known ? (stuck ? 'Couldn’t look at this picture.' : working ? 'Looking…' : ' ') : !picks.length ? ' ' : inRegion.every((f) => f.sure < UNSURE) ? 'Not sure of any of this. It only knows plain X-rays.' : '')) || TOOLS[tool].hint;
  /** Where it's tracing, kept a moment longer than the trace, so that its spinner never only flashes. */
  const slowTrace = useLinger(!!offer && !offer.list), traced = useRef<any>(null); if (offer) traced.current = offer.box;
  const palette = paper ? ON_PAPER : ON_SCAN, litUp = useMemo(() => { const n = lit && find(marks, lit); return n ? new Set([...shapesIn([n]), ...(wholeOf(marks, n.id) ? pathTo(marks, n.id).filter(isCombined) : [])].map((s) => s.id)) : null; }, [lit, marks]);
  const width = paper ? (layouts[layout]!.layout.kind === 'twelve' ? 720 : 680) : 280;
  const base = item.kind === 'signal' && signal && plan ? pageOf(signal, item.media.seconds, plan) : null;
  const toolButton = (t: ToolId) => { const { name, key, Icon } = TOOLS[t]; return <button key={t} type="button" class={`tool${t === 'trace' || t === 'anatomy' ? ' tool--best' : ''}`} aria-pressed={tool === t && !crop && !cut && !redacting} title={settings.shortcuts ? `${name} (${key})` : undefined} aria-keyshortcuts={settings.shortcuts ? key : undefined} onClick={() => pick(t)}><Icon size={18} aria-hidden="true" /><span>{name}</span>{settings.shortcuts && <kbd aria-hidden="true">{key}</kbd>}</button>; };
  const doing = shape && desk?.plays?.(shape), keyed = shape && 'keys' in shape && shape.keys ? Object.keys(shape.keys).map(Number) : null;
  /** Where what's chosen was a frame ago, to line it up by. */
  const before = !clip || playing || cut || !ghost || hidden || absent || (frame === first && !trim) ? [] : shapesIn(picked).flatMap((s) => { const f = frame === first ? last : frame - 1; return !unseen.has(s.id) && isOn(s, f) ? [clip.placed(s as never, f, frame)].filter((x) => x !== null).map((shape) => ({ id: s.id, shape })) : []; });
  const facing = (shape && desk?.facing?.(shape as never)) ?? null, turnedOf = desk?.turned;
  const homely = picked.some((n) => HOMES.includes(n.id)), opsRow = (name: string, work: (op?: Op) => void, set?: (op?: Op) => boolean, other?: string) => <div class="details__combine"><p aria-hidden="true"><strong>Combine</strong>{other && ` with ${other}`}</p><span class="ops ops--fill slides" ref={slides} role="group" aria-label={name}>{OPS.map(([op, word, Icon]) => <button key={word} type="button" class="tool" aria-pressed={set?.(op)} onClick={() => work(op)}><Icon size={16} aria-hidden="true" />{word}</button>)}</span></div>;
  const unlock = () => setLocks(new Set([...locks].filter((id) => !all([find(marks, id)].filter((n) => n !== undefined)).some((n) => inside.has(n.id)))));
  /** Buttons that each do something, side by side; nothing if there are none. */
  const cells = (name: string, of: ComponentChildren[]) => { const some = of.filter((x) => !!x); return some.length ? <div class="cells" role="group" aria-label={name}>{some}</div> : null; };
  const spin = (by: number) => (s: any, m?: Pt) => turnedOf!(s, by, m), flipped = (over: boolean) => (s: any, m?: Pt) => desk!.flipped!(s, over, m);
  const spins = ([['Turn left', RotateCcw, spin(-15)], ['Turn right', RotateCw, spin(15)], ['Flip across', CaretsToAxisDashedVertical, flipped(true)], ['Flip up and down', CaretsToAxisDashedHorizontal, flipped(false)]] as const).filter((_, i) => (i < 2 ? facing === null : kind !== 'text' && kind !== 'point'));
  /** What can be done to what's chosen. */
  const acts: Parameters<typeof Details>[0]['acts'] = !inside.size || !desk ? {} : stuckFast ? { shape: cells('Locked', [<button type="button" class="tool" onClick={unlock}><LockOpen size={16} aria-hidden="true" />Unlock</button>]) } : {
    shape: [
      canPoint && <div class="details__row"><strong aria-hidden="true">Adjust</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Adjust"><button type="button" class="tool" aria-pressed={!onPoints} onClick={() => { setPointsOf(null); setGrip(null); }}>Whole</button><button type="button" class="tool" aria-pressed={onPoints} title="Or double-click it" onClick={() => { if (!onPoints) editPoints(); }}>Points</button></span></div>,
      cells(live ? 'This shape' : 'These shapes', [
        tries?.id === live && live && <button type="button" class="tool" onClick={another}><WandSparkles size={16} aria-hidden="true" />Try another outline</button>,
        picked.length > 1 && !inWhole && <button type="button" class="tool" title="Group (⌘G)" onClick={together}><GroupIcon size={16} aria-hidden="true" />Group</button>,
        one && isGroup(one) && !one.combined && still && one.children.length > 1 && solid(one) && !homely && <button type="button" class="tool" onClick={asOne}><SquaresUnite size={16} aria-hidden="true" />Join</button>,
        isCombined(one ?? undefined) && !inWhole && <button type="button" class="tool" title="Separate (⇧⌘G)" onClick={apartAgain}><SquareSplitHorizontal size={16} aria-hidden="true" />Separate</button>,
        one && isGroup(one) && !one.combined && !homely && <button type="button" class="tool" title="Ungroup (⇧⌘G)" onClick={apart}><Ungroup size={16} aria-hidden="true" />Ungroup</button>,
      ]),
      canMerge ? opsRow('Combine', merge) : canDo ? opsRow('Combine', (op) => change(withMarks(does(marks, chosen, op))), (op) => picked.every((n) => n.op === op)) : partner && opsRow(`Combine with ${titleOf(partner.with)}`, mergeTwo, undefined, titleOf(partner.with)),
      turnedOf && (facing !== null || spins.length > 0) && <div class="details__row"><label for={facing !== null ? 'mark-turn' : undefined}>Turn</label><div class="details__turn">
        {facing !== null && <input id="mark-turn" class="input" inputMode="numeric" aria-label="Turn, in degrees" value={`${facing}°`} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onChange={(e) => { const v = parseFloat(e.currentTarget.value); if (Number.isFinite(v)) set(turnedOf(shape, v - facing)); else e.currentTarget.value = `${facing}°`; }} />}
        {spins.length > 0 && <span class="ops ops--fill">{spins.map(([name, Icon, work]) => <button key={name} type="button" class="tool" aria-label={name} title={name} onClick={() => reform(work)}><Icon size={16} aria-hidden="true" /></button>)}</span>}</div></div>,
    ],
    point: onPoint && <>
      {corner !== null && <span class="ops ops--fill slides" ref={slides} role="group" aria-label="This point"><button type="button" class="tool" aria-pressed={corner} onClick={() => set(desk.turn!(shape, grip!, true))}>Corner</button><button type="button" class="tool" aria-pressed={!corner} onClick={() => set(desk.turn!(shape, grip!, false))}>Smooth</button></span>}
      {cells('This point', [<button type="button" class="tool" onClick={addNext}>{kind === 'beats' ? 'Add a beat' : 'Add a point'}</button>, <button type="button" class="tool" onClick={dropPoint}>{kind === 'beats' ? 'Remove this beat' : 'Remove this point'}</button>])}
      {canHide && kind !== 'beats' && <label class="option"><input type="checkbox" checked={!!desk.grips(shape, { points: true }).find((g) => g.id === grip!.replace(/[<>]$/, ''))?.hidden} onChange={() => set(desk.hidePoint!(shape, grip!))} />Not visible here</label>}
    </>,
    moves: (doing || keyed || there) && <>
      {doing && <div class="details__row"><label for="mark-moves">Playing</label><select id="mark-moves" class="input input--small" aria-label="As the clip plays" value={doing.does} onChange={(e) => { const how = e.currentTarget.value as Plays, sort = sortOf(shape!); set(desk.playing!(shape, how)); if (how !== 'bend' || sort === 'drawn') setUsually((u) => ({ ...u, [sort]: how })); }}>{doing.could.map((id) => <option key={id} value={id}>{PLAYS[id]}</option>)}</select></div>}
      {keyed && <div class="details__row">{cells('This frame', [<button type="button" class="tool" aria-pressed={keyed.includes(frame)} disabled={absent || (keyed.length === 1 && keyed.includes(frame))} onClick={() => { if (keyed.includes(frame)) { const { [String(frame)]: _, ...keys } = (shape as { keys: Record<string, Pt[]> }).keys, less = { ...shape, keys } as any; set(isPlaced(less) ? based(less) : less); } else { setPlaying(false); set(desk.move(shape, null, [0, 0])); } }}><Diamond size={16} fill={keyed.includes(frame) ? 'currentColor' : 'none'} aria-hidden="true" />Set on this frame</button>])}</div>}
      {movers.length > 0 && <div class="details__row"><strong aria-hidden="true">Shown</strong><span class="ops ops--fill" role="group" aria-label="Shown">
        <button type="button" class="tool" aria-pressed={!!there && there[0] === frame && there[0] > 0} title="Not on the frames before this" onClick={() => showOn([frame, there && there[1] >= frame ? there[1] : count - 1])}>From here</button>
        <button type="button" class="tool" aria-pressed={!!there && there[1] === frame && there[1] < count - 1} title="Not on the frames after this" onClick={() => showOn([there && there[0] <= frame ? there[0] : 0, frame])}>To here</button>
        <button type="button" class="tool" aria-pressed={!!there && there[0] === 0 && there[1] === count - 1} title="On every frame" onClick={() => showOn([0, count - 1])}>All</button></span></div>}
    </>,
  };
  /** The colour it'd have if it weren't given one: its group's, or its number's. */
  const lent = picked[0] && pathTo(marks, picked[0].id).slice(0, -1).findLast((n) => n.colour)?.colour, own = colourOf(palette, { n: list.find((d) => inside.has(d.id) || chosen.includes(d.id))?.n ?? null, ...(lent && { colour: lent }) });
  const canRedact = !paper && !DEMO && !stuckFast && !homely && !inWhole && inside.size > 0 && shapesIn(picked).every((s) => solid(s) || (s.shape === 'outline' && s.closed));
  const from = item.source.url && !item.source.url.startsWith('data:') ? new URL(item.source.url).hostname.replace(/^www\./, '') : '';
  /** The panel on the right: whatever's going on, or what's chosen, or else the picture itself. */
  const panel = !desk ? null : redacting ? <section class="details" aria-labelledby="redact-title">
    <div class="panel__head"><h2 id="redact-title">Redact</h2></div>
    <div class="redact__pick"><span class="redact__colour" style={{ background: trying ?? redacting.colour }} /><p><Pipette size={16} aria-hidden="true" /> Click the picture to pick a colour.</p></div>
    <span class="ops ops--fill slides" ref={slides} role="group" aria-label="Colour">{([['Surroundings', redacting.round], ['Black', '#000000'], ['White', '#ffffff']] as const).map(([name, colour]) => <button key={name} type="button" class="tool" aria-pressed={redacting.colour === colour} onClick={() => setRedacting({ ...redacting, colour })}>{name}</button>)}</span>
    <p>This changes {clip ? 'every frame of the file' : 'the file'}, and can’t be undone.{from && ` The original is still on ${from}.`}</p>
    <div class="panel__go"><button type="button" class="button button--danger" onClick={() => void doneRedact()}>Redact for good</button><button type="button" class="button button--quiet" onClick={() => setRedacting(null)}>Cancel</button></div>
  </section> : crop ? <section class="details" aria-labelledby="crop-title">
    <div class="panel__head"><h2 id="crop-title">Crop</h2><button type="button" class="tool" onClick={() => { setCrop(cropBox([0, 0, 1, 1])); setGrip(null); }}>Whole picture</button></div>
    <div class="panel__go"><button type="button" class="button" onClick={doneCrop}>Done</button><button type="button" class="button button--quiet" onClick={() => { setCrop(null); setGrip(null); }}>Cancel</button></div>
  </section> : cut && clip ? <Trim clip={clip} span={cut} crop={item.kind === 'clip' ? item.view?.crop ?? [0, 0, 1, 1] : []} onSpan={(s) => { setCut(s); setFrame(s[0]); setPlaying(!motionReduced()); }} onDone={doneTrim} onCancel={() => setCut(null)} />
  : picked.length > 0 ? <Details key={chosen.join()} nodes={picked} marks={marks} palette={palette} paper={paper} still={still} anatomy={!!clip && mix > 0} warn={desk.warn ?? null} again={desk.again ?? null}
    onWords={(w) => swap((n) => ({ ...n, ...w }) as Node, chosen, `words ${chosen} ${Object.keys(w)}`)} onLook={(l) => swap((n) => Object.fromEntries(Object.entries({ ...n, ...l }).filter(([, v]) => v !== undefined)) as unknown as Node, chosen)} onShape={(s, key) => set(s, key)} sizes={desk.sizes ?? []}
    onInto={give} onShift={(by) => change(withMarks(shift(marks, chosen[0]!, by)))} onCopy={duplicate} onDelete={removeChosen}
    auto={own} acts={acts} last={canRedact && cells('For good', [<button type="button" class="tool tool--danger" onClick={() => void startRedact()}><EyeClosed size={16} aria-hidden="true" />Redact…</button>])} />
    : <About item={item} dirty={dirty} say={setMessage} onPut={putThere} onWords={(w, key) => change({ ...item, ...w } as Item, key)} />;
  // ---- The right-click menu: what's in the panel, and the keys, for whoever looks there first
  const openMenu = (id: string | null, asked: { at: [number, number]; keyed: boolean }, spot: Pt | null = null) => { if (crop || cut || redacting || offer) return; const n = hidden ? null : id; if (n && !pathTo(marks, n).some((x) => chosen.includes(x.id))) choose([n]); else if (!n) choose([]); setMenu({ ...asked, spot, id: n }); };
  const add1 = (set: ReadonlySet<string>) => new Set([...set, ...chosen]), menuOf = (): Section[] => !picked.length ? [
    { acts: [{ name: 'Paste', keys: '⌘V', off: !copied, work: () => pasteHere(menu!.spot) }, { name: 'Choose everything', keys: '⌘A', off: !marks.length, work: () => choose(marks.filter((n) => !unseen.has(n.id) && !locked.has(n.id)).map((n) => n.id)) }] },
    { acts: [{ name: 'Fit it in', keys: '⇧1', work: () => show.current?.(null) }, { name: hidden ? 'Show the marks' : 'Hide the marks', work: () => setHidden(!hidden) }, ...(off.size ? [{ name: 'Show what’s hidden', work: () => setOff(NONE) }] : []), ...(locks.size ? [{ name: 'Unlock everything', work: () => setLocks(NONE) }] : []), ...(still ? [{ name: 'Crop', work: () => void startCrop() }] : [])] },
  ] : [
    { acts: [{ name: 'Cut', keys: '⌘X', off: stuckFast, work: () => { copyChosen(); removeChosen(); } }, { name: 'Copy', keys: '⌘C', work: copyChosen }, { name: 'Paste', keys: '⌘V', off: !copied, work: () => pasteHere(menu!.spot) }, { name: 'Duplicate', keys: '⌘D', work: duplicate }] },
    { acts: [...(kind === 'text' ? [{ name: 'Change the words', off: stuckFast, work: () => write(shape, live) }] : one ? [{ name: labelled(one) ? 'Rename' : 'Add a label', work: nameIt }] : []), ...(canPoint && !onPoints ? [{ name: 'Adjust its points', off: stuckFast, work: editPoints }] : []), ...(live && (kind === 'box' || kind === 'area') && tools.includes('trace') ? [{ name: 'Trace what’s in it', off: stuckFast, work: () => void trace(kind === 'box' ? desk!.now?.(shape!) ?? shape : roundOf((shape as any).points), live) }] : []), ...(inside.size ? [{ name: 'Bring up to size', keys: '⇧2', work: () => show.current?.(extentOf([...inside])) }] : [])].filter((a) => a.name !== 'Bring up to size' || desk?.extent) },
    { acts: [...(picked.length > 1 && !inWhole ? [{ name: 'Group', keys: '⌘G', work: together }] : []), ...(one && isGroup(one) && !homely && !(one.combined && inWhole) ? [{ name: one.combined ? 'Separate' : 'Ungroup', keys: '⇧⌘G', work: apart }] : [])] },
    ...(stuckFast ? [] : canMerge ? [{ title: 'Combine', acts: OPS.map(([op, name]) => ({ name, work: () => merge(op) })) }] : partner ? [{ title: `Combine with ${titleOf(partner.with)}`, acts: OPS.map(([op, name]) => ({ name, work: () => mergeTwo(op) })) }] : []),
    { acts: [{ name: 'Hide', work: () => { setOff(add1(off)); choose([]); } }, stuckFast ? { name: 'Unlock', work: unlock } : { name: 'Lock', work: () => { setLocks(add1(locks)); setGrip(null); setPointsOf(null); } }] },
    { acts: [...(canRedact ? [{ name: 'Redact…', danger: true, work: () => void startRedact() }] : []), { name: 'Delete', keys: '⌫', off: stuckFast, danger: true, work: removeChosen }] },
  ];
  const drawing = DRAWS.has(tool) && !some && !fetching && !offer, goes = tool === 'anatomy' ? (fetching ? null : shelf) : drawing ? into : null, words = writing ? 'Escape, or a click outside it, to finish.' : redacting || crop || cut ? message || (crop ? 'Drag the edges.' : cut ? 'Drag the ends, or choose a loop.' : '') : clicking ? (tool === 'line' ? 'Click point to point. Double-click to finish.' : tool === 'area' ? 'Click corner to corner. Click the first again to finish.' : tool === 'pointer' ? 'Click what it points at.' : 'Click the opposite corner.') : hint.trim();
  return (
    <div class="page page--editor">
      <h1 class="visually-hidden">{item.title}</h1>
      <Bar inside>
        <div class="tools slides" ref={slides} role="group" aria-label="Tools">
          {GROUPS.map((g) => g.filter((t) => tools.includes(t))).filter((g) => g.length).map((g) => <div key={g[0]} class="tools__group">{g.map(toolButton)}</div>)}
          {item.kind === 'image' && <div class="tools__group"><button type="button" class="tool" aria-pressed={!!crop} onClick={() => (crop ? doneCrop() : void startCrop())}><Crop size={18} aria-hidden="true" /><span>Crop</span></button></div>}
          {clip && <div class="tools__group"><button type="button" class="tool" aria-pressed={!!cut} onClick={() => (cut ? doneTrim() : startTrim())}><Scissors size={18} aria-hidden="true" /><span>Trim</span></button></div>}
        </div>
        {layouts.length > 1 && <fieldset class="bar__layouts"><legend class="visually-hidden">Show as</legend><Segmented name="layout" of={layouts.map((l, i) => [i, l.name])} value={layout} onChange={(i) => { setLayout(i); setGrip(null); }} /></fieldset>}
        <div class="bar__tools">
          <button type="button" class="tool" aria-label={hidden ? 'Show the marks' : 'Hide the marks'} title={hidden ? 'Show the marks' : 'Hide the marks'} onClick={() => setHidden(!hidden)}>{hidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
          <ViewPop zoom={zoom} onZoom={setZoom} onCloser={(yes) => setZoom(closer(yes))} clip={clip && { view, gain, mix, ghost, onView: setView, onGain: setGain, onMix: setMix, onGhost: setGhost }} />
          <button type="button" class="tool" aria-label="Undo" title="Undo (⌘Z)" disabled={!past.length || !!redacting} onClick={undo}><Undo2 size={18} aria-hidden="true" /></button>
          <button type="button" class="tool" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!future.length || !!redacting} onClick={redo}><Redo2 size={18} aria-hidden="true" /></button>
          {DEMO && <button type="button" class="tool" onClick={copyOut}><Copy size={18} aria-hidden="true" /><span class="bar__word">Copy the marks</span></button>}
          <button type="button" class={`tool bar__save${dirty ? ' bar__save--due' : ''}`} title={dirty ? 'Save (⌘S)' : undefined} onClick={save}>{dirty ? <Save size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{dirty ? 'Save' : 'Saved'}</button>
        </div>
      </Bar>
      <main class="editor">
        <aside class="editor__layers" aria-label="Marks">
          {desk && <div class="panel" inert={!!crop || !!cut || !!redacting}>
            {open && known && <Anatomy all={inRegion} left={picks.length} region={region} guess={seen!.guess} least={least} onRegion={setRegion} onLeast={setLeast} onClose={() => { setOpen(false); setRow(null); if (tool === 'anatomy') pick('select'); }} />}
            <Tree lines={rows} drawn={list} colour={(d) => colourOf(palette, d)} ink={paper ? '#fff' : '#1d1b18'} chosen={new Set(chosen)} hot={hot?.id ?? null} open={isOpen} onOpen={(k, on) => setFolds((f) => ({ ...f, [k]: on }))} say={desk.say} warn={desk.warn ?? null}
              onChoose={(id, more) => (more ? toggle(id) : choose([id]))} onAdd={add} onPlace={dropped} takes={takes} onLight={setLit} onHot={setRow} onNew={newGroup}
              off={off} locks={locks} onOff={(id) => setOff(flip(off, id))} onLock={(id) => { setLocks(flip(locks, id)); setGrip(null); setPointsOf(null); }} onRename={nameIt} onMenu={openMenu} />
          </div>}
        </aside>
        <div class="editor__work">
          {error ? <p class="error stage__wait" role="alert">Couldn’t open it: {error}.</p> : !desk ? <p class="quiet stage__wait">Opening…</p> : (
            <div class={`stage-frame stage-frame--${item.kind}${crop ? ' stage-frame--crop' : ''}`} style={{ '--shape': desk.view[2] / desk.view[3], '--least': `${width}px` }}>
              <Stage surface={surface} shapeAt={(id) => { const s = crop ?? find(marks, id); return s && !crop ? desk.now?.(s) ?? s : s; }} tool={redacting ? 'colour' : tool} chosen={redacting || cut ? NONE : crop ? CROP : hidden ? NONE : inside} held={redacting || cut ? null : crop ? 'crop' : hidden || writing || tool === 'anatomy' || stuckFast || absent || (live && unseen.has(live)) ? null : live ?? (isCombined(one ?? undefined) ? one!.id : null)} grip={grip} points={onPoints} lit={litUp} locked={locked} hand={!clip} show={show} whole={(id) => (crop ? null : pathTo(marks, id).slice(0, -1).findLast((n) => chosen.includes(n.id) || isCombined(n) && inside.has(n.id))?.id ?? null)} onCorners={setClicking} onRound={crop || cut || hidden ? undefined : (ids, more) => choose([...new Set([...(more ? chosen : []), ...ids.filter((id) => !locked.has(id))])])} zoom={zoom} onZoom={setZoom} least={width}
                onSpot={(q) => { if (redacting) setTrying(q && pickAt(q)); else at(q); }} onTap={(q, touch, over) => { if (redacting) { setRedacting({ ...redacting, colour: pickAt(q) }); return; } const was = hot?.id, id = at(q)[0], f = picks.find((x) => x.id === id); if (f) { if (!touch || was === id) add([f]); } else if (over) choose([over]); }}
                tag={hot && !row ? <><strong>{nameOf(hot.id, hot.pieces.length)}</strong> {percent(hot)}%{below.slice(1, 3).map((f) => <span key={f.id} class="quiet">{nameOf(f.id, f.pieces.length)} {percent(f)}%</span>)}</> : null}
                label={`${item.title.replace(/\.$/, '')}. The list beside it has every mark, and can move them.${drawing ? ` Enter places ${tool === 'area' ? 'an area' : tool === 'ellipse' ? 'an oval' : tool === 'arrow' || tool === 'pointer' ? 'an arrow' : tool === 'text' ? 'some text' : tool === 'beats' ? 'beats' : tool === 'trace' ? 'a box to trace in' : `a ${tool}`}.` : ''}`} onChoose={cut ? () => undefined : crop ? (_, g) => setGrip(g ?? null) : (id, g, more) => (more && id ? toggle(id) : choose(id ? [id] : [], g))} onMove={(s, another) => (crop ? setCrop(s.get('crop') as typeof crop) : moved(s, another))} onDraw={(s) => (tool === 'trace' ? void trace(s) : tool === 'text' ? write(s) : draw(s))} onWrite={(id) => write(find(marks, id), id)} onMenu={openMenu}
                writing={writing && item.kind !== 'signal' ? { shape: writing.shape, high: item.media.height, wide: item.media.width, colour: colourOf(palette, list.find((d) => d.id === writing.id) ?? { n: null }), onDone: written } : null} offers={redacting ? [] : offer ? [{ shape: some ? some[0] : offer.box, hot: true }] : ghosts}
                under={before.length && desk.faded ? (u, fit) => desk.faded!(before, u, fit) : null} working={slowTrace ? (offer?.box ?? traced.current) : null} onHold={() => setPlaying(false)} onTooSmall={() => { choose([]); setMessage(tool === 'select' ? '' : 'Too small.'); }}
                onDoublePoint={(at, u, sure) => { if (crop || !live || stuckFast) return; if (kind === 'text') return write(shape, live); if (canPoint && !onPoints) return editPoints(); const s = sure && desk.addPoint?.(shape, at, u); if (s) set(s); }}>
                {base && <svg class="stage__base" viewBox={`0 0 ${base.width} ${base.height}`} aria-hidden="true"><Paper html={drawPaper(base, signal!)} /></svg>}
                {item.kind === 'image' && <Picture src={pictureUrl(item)} box={desk.view} w={item.media.width} h={item.media.height} />}
                {hot?.map && item.kind === 'image' && <Heat map={hot.map} on={(hot.on ?? [0, 0, 1, 1]).map((v, i) => v * (i % 2 ? item.media.height : item.media.width))} box={desk.view} />}
                {clip && <Frame clip={clip} view={view} frame={frame} gain={gain} box={desk.view} />}
              </Stage>
              <Say words={words} plain={!!message && words === message && PLAIN.test(message)} stays={clicking || !!writing || (!!message && LASTS.test(message)) || fetching || stuck} now={blocks.current}>
                {goes && !crop && !cut && !redacting && !clicking && <span>Adding to <strong>{goes.label?.trim() || 'the group'}</strong> <button type="button" class="link-button" onClick={() => choose([])}>On its own instead</button></span>}
                {tool === 'anatomy' && stuck && !known ? <button type="button" class="button button--quiet button--small" onClick={() => { setMessage(''); setStuck(false); }}>Try again</button> : fetching && !crop && !redacting && ['absent', 'getting', 'failed'].includes((tool === 'anatomy' ? xray : model).stage) && <Fetching status={tool === 'anatomy' ? xray : model} onDownload={helper.download} onStart={helper.start} />}
              </Say>
            </div>
          )}
          {clip && <Timeline clip={clip} crop={item.kind === 'clip' ? item.view?.crop ?? [0, 0, 1, 1] : []} span={cut ? [0, count - 1] : [first, last]} cut={cut} on={there && !hidden ? { span: there, colour: colourOf(palette, list.find((d) => inside.has(d.id)) ?? { n: null }) } : null} frame={frame} playing={playing} keys={keyed ?? []} onFrame={go} onStep={stepFrame} onPlay={() => setPlaying(!playing)} onCut={(s, f) => { setCut(s); go(f); }} onOn={(s, f) => { showOn(s, `on ${[...inside]}`); go(f); }} />}
        </div>
        <aside class="editor__side" aria-label="Settings"><div class="panel">{panel}</div></aside>
        {menu && <Menu key={menu.at.join()} at={menu.at} keyed={menu.keyed} sections={menuOf()} onClose={() => setMenu(null)} />}
      </main>
    </div>
  );
}

/**
 * What's going on, or what to do next, low on the picture and only while it's news. It's all said to a screen reader. For
 * everyone else, `plain` things they've just seen for themselves aren't, and the rest fades unless it `stays`.
 */
function Say({ words, plain, stays, now, children }: { words: string; plain: boolean; stays: boolean; /** It's about to hold everything up, so say so at once. */ now: boolean; children: ComponentChildren }) {
  const busy = /…$/.test(words), slow = useLinger(busy, now ? 0 : 250), last = useRef(''), [old, setOld] = useState(''), more = toChildArray(children).length > 0; if (busy) last.current = words; const text = slow ? last.current : busy ? '' : words;
  useEffect(() => { if (stays || slow || !text) return; const id = setTimeout(() => setOld(text), 5000); return () => { clearTimeout(id); setOld(''); }; }, [text, stays, slow]);
  const gone = !more && (!text || plain || (old === text && !stays && !slow));
  return <div class={`say${gone ? ' say--gone' : ''}`}>{slow && <Spinner />}<p role="status">{text}</p>{children}</div>;
}
/** Kept apart, so moving a mark doesn't draw the paper again. */
function Paper({ html }: { html: string }) { return useMemo(() => <g dangerouslySetInnerHTML={{ __html: html }} />, [html]); }
function Picture({ src, box: [x, y, w, h], w: W, h: H }: { src: string; box: readonly number[] & [number, number, number, number]; w: number; h: number }) {
  return <svg class="stage__base" viewBox={`${x} ${y} ${w} ${h}`} aria-hidden="true"><image href={src} width={W} height={H} /></svg>;
}
/** How sure the model is at each spot: solid where it's certain, fading where it isn't. It's a square round the part it looked at (`on`), which may not be the part on show (`box`). */
function Heat({ map, on: [x, y, w, h], box }: { map: Uint8Array; on: number[]; box: readonly number[] }) {
  const c = useRef<HTMLCanvasElement>(null), side = Math.max(w!, h!), at = (v: number, k: 0 | 1) => `${((v - box[k]!) / box[k + 2]!) * 100}%`;
  useEffect(() => { const g = c.current!.getContext('2d')!, im = g.createImageData(MAP, MAP); map.forEach((v, i) => im.data.set([255, 210, 63, v * 0.55], i * 4)); g.putImageData(im, 0, 0); }, [map]);
  return <div class="heat" aria-hidden="true"><canvas ref={c} width={MAP} height={MAP} style={{ width: `${(side / box[2]!) * 100}%`, height: `${(side / box[3]!) * 100}%`, left: at(x! + (w! - side) / 2, 0), top: at(y! + (h! - side) / 2, 1) }} /></div>;
}
function Frame({ clip, view, frame, gain, box: [x, y, w, h] }: { clip: Clip; view: View; frame: number; gain: number; box: [number, number, number, number] }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { c.current!.getContext('2d')!.drawImage(clip.picture(view, frame), -x, -y); }, [clip, view, frame, x, y]);
  return <canvas ref={c} class="stage__base" width={Math.round(w)} height={Math.round(h)} aria-hidden="true" style={gain ? { filter: `brightness(${1 + gain * 2.5}) contrast(${1 - gain * 0.15})` } : undefined} />;
}
