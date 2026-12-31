/**
 * An item: one image, clip or signal (an ECG, a rhythm strip), where it came from, and what is marked on it.
 * On disk it is a folder, items/<id>/, holding item.json and the files it names. SPEC.md beside this says it in words.
 *
 * Two ideas carry the rest:
 *  1. Marks are a tree, as in an SVG: shapes, and groups of them. A label is something a shape or a group can have.
 *  2. A shape sits in the thing's own terms, never the screen's: a picture's in fractions of its width and height, a
 *     signal's in lead, seconds and millivolts. So it stays put however, and however big, the thing is drawn.
 */
import { z } from 'zod';
import { LICENCES, type Licence } from './licences.ts';

export const VERSION = 2;
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use lower-case words joined by hyphens, like two-pvc-shapes');
const words = z.string().trim().min(1, 'write something here');
const day = z.iso.date('use a YYYY-MM-DD date');
const file = z.string().regex(/^[\w-]+(\.[\w-]+)+$/, 'name a file beside item.json');
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

// ---- What any shape or group can have ------------------------------------------------------------------------------
/** What an area is, for colouring anatomy. */
export const TISSUES = ['blood', 'muscle', 'fluid', 'clot', 'organ', 'vein', 'bone', 'lung', 'other'] as const;
/** Each has a shade for paper and one for a scan that stand out there (draw/svg.ts). Plain is for what has no label. */
export const COLOURS = ['yellow', 'blue', 'pink', 'green', 'orange', 'purple', 'plain'] as const;
/** none: only its fill shows. */
export const LINES = ['solid', 'dashed', 'dotted', 'none'] as const;
/** Which ends of a line have an arrowhead. */
export const HEADS = ['end', 'start', 'both'] as const;
/** What a part of a combined shape does to those before it, if it isn't simply joined on. */
export const OPS = ['cut', 'overlap'] as const;
const node = {
  id,
  /** What it is. With one, it has a number, a place in the list learners read, and a name for a screen reader. */
  label: words.optional(),
  /** What it shows, in a sentence: for a caption, and read out to anyone who can't see it. */
  describe: words.optional(),
  // These pass down to what's in a group, till something there sets its own. Left out, the colour goes by the number.
  tissue: z.enum(TISSUES).optional(),
  colour: z.enum(COLOURS).optional(),
  line: z.enum(LINES).optional(),
  fill: z.boolean().optional(),
  /** Only in a combined shape. cut: takes itself away from what comes before it. overlap: leaves only what they share. */
  op: z.enum(OPS).optional(),
};
const shape = {
  ...node,
  /** What drew it, if not a person: the model, which part it took it for, and how sure it was. edited: changed by hand since. */
  by: z.strictObject({ model: words, part: words.optional(), sure: z.number().min(0).max(1).optional(), edited: z.literal(true).optional() }).optional(),
};

/** On a clip: the frames it's there for, first to last, counted from 0. Left out, it's there throughout. */
const drawnShape = { ...shape, frames: z.tuple([z.int().min(0), z.int().min(0)]).optional() };

// ---- Shapes on a picture -------------------------------------------------------------------------------------------
const FRACTION = 'a point is [across, down], each a fraction from 0 to 1';
const fraction = z.number(FRACTION).min(0, FRACTION).max(1, FRACTION);
const point = z.tuple([fraction, fraction], FRACTION);
const anywhere = z.tuple([z.number(FRACTION), z.number(FRACTION)], FRACTION);
/** Turned about its middle, by this many degrees clockwise as the picture's seen. */
const turn = z.number().gt(0).lt(360).optional();
/** Points nobody can see, by their place in the list: worked out, so drawn dashed. */
const hidden = z.array(z.int().min(0)).optional();
/** Joined by a curve, not straight lines. */
const smooth = z.boolean().optional();

const heads = z.enum(HEADS).optional();
/** How the line bends at a point, by its place in the list, where someone has set it: two handles as in any drawing app, [across, down] from the point, the one before it and the one after. All noughts is a corner. */
const handles = z.record(z.string().regex(/^\d+$/), z.tuple([z.number(), z.number(), z.number(), z.number()])).optional();

/**
 * On a clip these can move: where it's put, on one or more frames (counted from 0), in its own terms. The shape's own
 * place is the first of them. moves is as an outline's: whole follows what's under it in one piece, and still goes
 * steadily from each place to the next. With no keys it's in the one place throughout.
 */
const moving = <T extends z.ZodRawShape>(where: T) => ({ moves: z.enum(['whole', 'still']).optional(), keys: z.record(z.string().regex(/^\d+$/), z.strictObject(where)).optional() });
const pictureShapes = [
  /** Drawn as a pin with its tip on the spot. lean: which way its head is from there, in degrees clockwise from straight up. Left out, it's wherever there's room, up and to the right for choice. */
  z.strictObject({ ...drawnShape, shape: z.literal('point'), at: point, lean: z.number().min(0).lt(360).optional(), ...moving({ at: point }) }),
  // Turned, the corners it would have if it weren't can be off the picture, though it isn't. The check below sees to the rest.
  z.strictObject({ ...drawnShape, shape: z.literal('box'), from: anywhere, to: anywhere, turn, ...moving({ from: anywhere, to: anywhere, turn }) }),
  z.strictObject({ ...drawnShape, shape: z.literal('ellipse'), at: point, r: point, turn, ...moving({ at: point, r: point, turn }) }),
  z.strictObject({ ...drawnShape, shape: z.literal('line'), points: z.array(point).min(2), smooth, handles, hidden, heads }),
  z.strictObject({ ...drawnShape, shape: z.literal('area'), points: z.array(point).min(3), smooth, handles, hidden }),
  /** Words on the picture. at: their middle. size: the type's, as a fraction of the picture's height, so they keep their place and their size on it. A new line is a new line. */
  z.strictObject({ ...drawnShape, shape: z.literal('text'), at: point, text: words, size: z.number().positive().max(1), turn, ...moving({ at: point, turn }) }),
] as const;
/**
 * A curve that goes with a clip: its points as set by hand on one or more frames (counted from 0), and how it gets
 * from one to the next. bend: follows what's under it, part by part. whole: follows it in one piece. still: follows
 * nothing. It stays where it was put, or goes steadily from each place to the next.
 */
const outline = z.strictObject({
  ...drawnShape,
  shape: z.literal('outline'),
  closed: z.boolean(),
  moves: z.enum(['bend', 'whole', 'still']),
  keys: z.record(z.string().regex(/^\d+$/), z.array(z.tuple([z.number(), z.number()])).min(2)),
  hidden,
  heads,
});

// ---- Shapes on a signal --------------------------------------------------------------------------------------------
const seconds = z.number().min(0);
const signalShapes = [
  /** A box on one lead. Without mv it is as tall as the row. */
  z.strictObject({ ...shape, shape: z.literal('box'), lead: words, from: seconds, to: seconds, mv: z.tuple([z.number(), z.number()]).optional() }),
  /** An arrow down at the trace; its tip finds the trace. */
  z.strictObject({ ...shape, shape: z.literal('arrow'), lead: words, at: seconds, text: z.string().min(1).max(4).optional() }),
  /** An arrow over every beat in a stretch, found from the trace; gaps adds the milliseconds between them. times: where they are, once someone has corrected them. */
  z.strictObject({ ...shape, shape: z.literal('beats'), lead: words, from: seconds, to: seconds, text: z.string().min(1).max(4).optional(), gaps: z.boolean().optional(), times: z.array(seconds).min(1).optional() }),
] as const;

// ---- The tree, and the rest ----------------------------------------------------------------------------------------
type Bare = z.infer<z.ZodObject<typeof node, z.core.$strict>>;
type GroupOf<S> = Bare & { shape: 'group'; combined?: true | undefined; children: (S | GroupOf<S>)[] };
type Kind = z.core.$ZodTypeDiscriminable;
/**
 * Shapes, and groups of them, to any depth. A group is only a holder: it's drawn as what's in it. Unless it's combined:
 * then what's in it is worked out in turn, each part joined to those before it, cut out of them or laid over them (op),
 * and only the outcome is drawn, as one shape. The parts are kept, so any can still be changed.
 */
function treeOf<const T extends readonly [Kind, ...Kind[]]>(shapes: T): z.ZodType<(z.output<T[number]> | GroupOf<z.output<T[number]>>)[]> {
  const group = z.strictObject({ ...node, shape: z.literal('group'), combined: z.literal(true).optional(), get children(): z.ZodType { return z.array(any); } }), any = z.discriminatedUnion('shape', [group, ...shapes]);
  return z.array(any) as any;
}

const about = {
  format: z.literal(VERSION),
  id,
  /** There before the marks are, so it says what is seen, never what it is: "An ECG, rate about 105". */
  title: words,
  /** What it shows, in words: an image's interpretation. Casebook reads it out as the picture's alt text while a learner is still looking, so findings, not the diagnosis. */
  alt: words,
  source: z.strictObject({
    /** Which source plug-in it came through, and its name for it there. */
    site: id,
    ref: z.string().min(1).optional(),
    url: z.url().optional(),
    /** The page of the copy that was fetched, where that isn't the original. */
    copy: z.url().optional(),
    author: words,
    saved: day,
    /** What the source says it shows. For whoever is choosing: it gives the answer away. */
    says: z.string().optional(),
    /** A figure printed in an open paper: ref is the paper's DOI, author who wrote it. */
    figure: z.strictObject({ paper: words, journal: words, which: words }).optional(),
  }),
  licence: z.enum(Object.keys(LICENCES) as [Licence, ...Licence[]], 'not a licence this can carry (NoDerivatives rules out drawing over it)'),
  /** The credit line, worded as the source asks, ready to show: some of its parts are links. */
  credit: z.array(z.strictObject({ text: z.string().min(1), url: z.url().optional() })).min(1),
  /** Who checked the marks, and when. Any change to them clears it. */
  checked: z.strictObject({ by: words, on: day }).nullable(),
};
/** How a picture is shown: the part on show, plain patches over giveaway words, and centimetres a pixel. Fractions throughout. */
const view = z.strictObject({
  crop: z.tuple([fraction, fraction, fraction, fraction]).optional(),
  covers: z.array(z.tuple([fraction, fraction, fraction, fraction])).optional(),
  cm: z.number().positive().optional(),
});
/** And of a clip, the frames that play, first to last, counted from 0. The file and the marks still have them all. */
const clipView = view.extend({ trim: z.tuple([z.int().min(0), z.int().min(0)]).optional() });
const pixels = z.int().positive();

export const itemSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({ ...about, kind: z.literal('image'), media: z.strictObject({ file, sha256, width: pixels, height: pixels }), view: view.optional(), marks: treeOf(pictureShapes) }),
    z.strictObject({
      ...about,
      kind: z.literal('clip'),
      media: z.strictObject({ file, sha256, width: pixels, height: pixels, frames: z.int().positive(), fps: z.number().positive() }),
      view: clipView.optional(),
      /**
       * Worked out from the rest and safe to rebuild, so a player needs no tracker: where each outline is on each frame,
       * and, for some, every frame on one sheet, cropped and covered.
       */
      derived: z.strictObject({ sheet: z.strictObject({ file, w: pixels, h: pixels, cols: pixels }).optional(), tracks: file }).optional(),
      marks: treeOf([...pictureShapes, outline]),
    }),
    z.strictObject({
      ...about,
      kind: z.literal('signal'),
      /** The samples: a JSON file, { rate, leads: { II: [whole microvolts, …] } }. */
      media: z.strictObject({ file, sha256, rate: z.number().positive(), seconds: z.number().positive(), leads: z.array(words).min(1) }),
      marks: treeOf(signalShapes),
    }),
  ])
  .superRefine((item, ctx) => {
    const wrong = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const ids = new Set<string>();
    const look = (nodes: Node[], path: (string | number)[], combined = false) =>
      nodes.forEach((s, i) => {
        const at = [...path, i];
        if (ids.has(s.id)) wrong([...at, 'id'], `two marks are called "${s.id}"`);
        ids.add(s.id);
        if (s.op && !combined) wrong([...at, 'op'], 'is only for a part of a combined shape');
        if (combined && !(s.shape === 'group' ? s.combined : ['area', 'box', 'ellipse'].includes(s.shape))) wrong(at, 'can’t be part of a combined shape: only areas, boxes, ovals and other combined shapes can');
        if (s.shape === 'group') {
          if (s.combined && item.kind !== 'image') wrong([...at, 'combined'], 'is only for a still picture');
          return look(s.children as Node[], [...at, 'children'], !!s.combined);
        }
        if ('frames' in s && s.frames) { const [a, b] = s.frames; if (item.kind !== 'clip') wrong([...at, 'frames'], 'is only for a clip'); else if (a > b) wrong([...at, 'frames'], 'is [first, last]'); else if (b >= item.media.frames) wrong([...at, 'frames'], `goes past the end of the clip (it has ${item.media.frames} frames, counted from 0)`); }
        if (s.shape === 'box' && !('lead' in s)) for (const [k, w] of [[null, s], ...Object.entries(s.keys ?? {})] as const) if (!w.turn && [...w.from, ...w.to].some((v) => v < 0 || v > 1)) wrong([...at, ...(k ? ['keys', k] : []), 'from'], FRACTION);
        if (s.shape !== 'outline' && ('keys' in s || 'moves' in s)) {
          const { keys, moves } = s as Extract<PictureShape, { shape: 'point' }>, set = Object.keys(keys ?? {}).map(Number).sort((a, b) => a - b), first = set.length ? keys![set[0]!]! : null;
          if (item.kind !== 'clip') wrong([...at, keys ? 'keys' : 'moves'], 'is only for a clip');
          else if (!first || !moves) wrong([...at, first ? 'moves' : 'keys'], first ? 'say how it gets from one place to the next: still, or whole' : 'set where it is on at least one frame');
          else if (set.at(-1)! >= item.media.frames) wrong([...at, 'keys'], `is set on a frame after the clip ends (it has ${item.media.frames}, counted from 0)`);
          else for (const f of ['at', 'r', 'from', 'to', 'turn']) if (JSON.stringify((s as Record<string, unknown>)[f]) !== JSON.stringify((first as Record<string, unknown>)[f])) { wrong([...at, f], `isn’t where it’s first put, on frame ${set[0]}`); break; }
        }
        if ('handles' in s && s.handles && Object.keys(s.handles).some((k) => Number(k) >= s.points.length)) wrong([...at, 'handles'], `names a point that isn't there: there are ${s.points.length}, counted from 0`);
        if ('hidden' in s && s.hidden) {
          const n = 'points' in s ? s.points.length : Math.min(...Object.values(s.keys).map((k) => k.length));
          if (s.hidden.some((h) => h >= n)) wrong([...at, 'hidden'], `names a point that isn't there: there are ${n}, counted from 0`);
        }
        if (s.shape === 'outline' && s.closed && s.heads) wrong([...at, 'heads'], 'is only for a line');
        if (s.shape === 'outline' && item.kind === 'clip') {
          const keys = Object.entries(s.keys);
          if (!keys.length) wrong([...at, 'keys'], 'set it by hand on at least one frame');
          if (keys.some(([f]) => Number(f) >= item.media.frames)) wrong([...at, 'keys'], `is set on a frame after the clip ends (it has ${item.media.frames}, counted from 0)`);
          if (new Set(keys.map(([, p]) => p.length)).size > 1) wrong([...at, 'keys'], 'has a different number of points on different frames');
        }
        if ('lead' in s && item.kind === 'signal') {
          if (!item.media.leads.includes(s.lead)) wrong([...at, 'lead'], `there is no lead ${s.lead} here, only ${item.media.leads.join(', ')}`);
          if (s.shape !== 'arrow' && s.from >= s.to) wrong([...at, 'from'], 'starts after it ends');
          if ((s.shape === 'arrow' ? s.at : s.to) > item.media.seconds + 1e-6) wrong(at, `goes past the end (${item.media.seconds} s)`);
          if (s.shape === 'box' && s.mv && s.mv[0] >= s.mv[1]) wrong([...at, 'mv'], 'is [low, high]');
        }
      });
    if (item.kind === 'clip' && item.view?.trim) { const [a, b] = item.view.trim; if (a >= b) wrong(['view', 'trim'], 'is [first, last]'); else if (b >= item.media.frames) wrong(['view', 'trim'], `goes past the end of the clip (it has ${item.media.frames} frames, counted from 0)`); }
    look(item.marks as Node[], ['marks']);
  });

export type Item = z.infer<typeof itemSchema>;
export type ImageItem = Extract<Item, { kind: 'image' }>;
export type ClipItem = Extract<Item, { kind: 'clip' }>;
export type SignalItem = Extract<Item, { kind: 'signal' }>;
export type PictureShape = Exclude<ClipItem['marks'][number], { shape: 'group' }>;
export type SignalShape = Exclude<SignalItem['marks'][number], { shape: 'group' }>;
export type Shape = PictureShape | SignalShape;
export type Node = Shape | GroupOf<Shape>;
export type Combined = GroupOf<Shape> & { combined: true };
export type Op = (typeof OPS)[number];
export type Style = Pick<Bare, 'colour' | 'line' | 'fill'>;
export interface Signal { rate: number; leads: Record<string, number[]> }
/** tracks.json. `for` says which outlines it was worked out from; paths by the outline's id: [frame][point][x, y], in the clip's pixels. */
export interface Tracks {
  for: string; paths: Record<string, [number, number][][]>;
  /** The same for a point, a box, an oval or some text that moves: [frame] → where it is, as in its keys. */
  places?: Record<string, NonNullable<Extract<PictureShape, { shape: 'point' | 'box' | 'ellipse' | 'text' }>['keys']>[string][]> | undefined;
}

/** What went wrong, a line each: where, then what. */
export const problemsIn = (e: z.ZodError) => e.issues.map((i) => `${i.path.join('.') || 'item'}: ${i.message}`);
