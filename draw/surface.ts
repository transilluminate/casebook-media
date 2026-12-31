/**
 * What a drawing tool needs to know about the thing it's drawing on. A signal and a picture each answer it in their own
 * terms (lead, seconds, millivolts; or fractions of a picture, frame by frame), so there is one editor for both.
 * Places on the page are in the drawing's own units: millimetres of ECG paper, or pixels of the picture.
 */
export type Pt = [number, number];
export type ToolId = 'select' | 'trace' | 'anatomy' | 'box' | 'area' | 'line' | 'ellipse' | 'point' | 'pointer' | 'text' | 'arrow' | 'beats';
/** What a shape does as a clip plays. bend and whole: goes along with what's under it, part by part or in one piece. still: goes where it's put, frame by frame. stay: the one place, whatever the frame. */
export type Plays = 'bend' | 'whole' | 'still' | 'stay';
/** Something to take hold of: an edge, a corner, a point. */
export interface Grip { id: string; name: string; at: Pt; hidden?: boolean; /** Of an edge or corner: which way it's dragged, in degrees clockwise from rightwards. */ way?: number; /** Already drawn as something to take hold of, so it needs no dot. */ bare?: boolean; /** One of a point's two handles: where the point is, to draw it joined to. */ from?: Pt }
/** What's wanted of a shape's grips. */
export interface Hold {
  /** The one chosen: a point has its handles too, straight after it. */
  grip?: string | null | undefined;
  /** Its points, rather than the box round it. Only for what has points. */
  points?: boolean | undefined;
  /** Units to a screen pixel. With it there's one to turn the shape by, if it can be turned. */
  u?: number | undefined;
}
/** The end of a pin. It goes where it's dragged, and the pin swings round after it. */
export const TIP = 'tip';
/** The grip a shape's turned by. */
export const TURN = 'turn';
export interface Look {
  /** Units to a screen pixel, so lines and numbers stay the same size on screen. */
  u: number;
  /** The same as if the picture just fitted its space. Numbers, pins and arrows go by this, so they get bigger and smaller with the picture; what's taken hold of goes by u. */
  fit?: number;
  /** What's chosen, by id: on its own, or as part of a group. */
  chosen: ReadonlySet<string>;
  /** The one that shows what to take hold of it by, if just one is chosen. */
  held?: string | null;
  grip?: string | null;
  /** Whether it shows its points. */
  points?: boolean;
  /** What's being pointed at in the list, to pick out from the rest. */
  lit?: ReadonlySet<string> | null;
}
export interface Surface<S> {
  /** x, y, width and height of what's on show. */
  view: [number, number, number, number];
  /** Of the whole thing, whatever's on show: what a fraction is a fraction of. */
  size: [number, number];
  tools: ToolId[];
  /** One press of an arrow key. */
  step: number;
  /** The marks as SVG. Each shape is a <g data-id>. */
  marks(look: Look): string;
  /** A shape from what was drawn: a drag, a freehand line, or a tap. Null if it was too small to mean anything. */
  make(tool: ToolId, path: Pt[], u: number): S | null;
  /** What drawing it looks like so far. */
  trail(tool: ToolId, path: Pt[], u: number, fit?: number): string;
  /** What a tool would make, before it's used: all it could, faintly, and what's under the pointer plainly. */
  preview?(tool: ToolId, at: Pt | null, u: number): string;
  /** Something to line a shape, or one grip of it, up by, as it's dragged. */
  guide?(shape: S, grip: string | null, u: number): string;
  /** A shape of a sensible size, in the middle, for anyone who can't or would rather not drag. */
  start(tool: ToolId): S;
  grips(shape: S, how?: Hold): Grip[];
  /** The shape with one grip moved, or all of it (null). free: a handle goes without the other following. even: it keeps its proportions. */
  move(shape: S, grip: string | null, by: Pt, how?: { free?: boolean; even?: boolean; fit?: number }): S;
  /** On an ECG: beats someone has corrected, found afresh. Null if that would change nothing. */
  again?(shape: S): S | null;
  /** On a clip: whether it's there on the frame on show. */
  on?(shape: S): boolean;
  /** Whether it has points to show, or could have; and it made of them, if it isn't. */
  pointed?(shape: S): S | null;
  /** On a clip: a shape as it is on the frame on show. */
  now?(shape: S): S;
  /** On a clip: what a shape does as it plays, all it could do, and it made to do something else, from where it is now. */
  plays?(shape: S): { does: Plays; could: Plays[] };
  playing?(shape: S, how: Plays): S;
  /** Moved so far on every frame, not just the one on show. */
  along?(shape: S, by: Pt): S;
  /** Its middle, which it turns about. */
  middle?(shape: S): Pt;
  /** Which way it's turned, or a pin leans, in degrees clockwise. Null if it has no such thing. */
  facing?(shape: S): number | null;
  /** Turned so many degrees clockwise, or its other side shown, about its middle or somewhere else. */
  turned?(shape: S, by: number, about?: Pt): S;
  flipped?(shape: S, across: boolean, about?: Pt): S;
  /** So many times the size, all in proportion. */
  sized?(shape: S, by: number, about?: Pt): S;
  /** A shape only suggested, not yet anyone's. Faint, when it's one of many. */
  ghost?(shape: S, u: number, hot: boolean, faint?: boolean, fit?: number): string;
  /** What some of the marks were like a moment ago, each just as it's drawn, but faint: to go under them. */
  faded?(was: { id: string; shape: S }[], u: number, fit?: number): string;
  /** What it is, in a word. */
  say(shape: S): string;
  /** The type sizes on offer for words on it. */
  sizes?: [small: number, medium: number, large: number];
  /** Why it won't be seen, if it won't. */
  warn?(shape: S): string;
  /** The box it fits in: left, top, right, bottom. */
  extent?(shape: S): [number, number, number, number];
  /** Straight lines from corner to corner, for the tools that can be clicked round something. */
  corners?(tool: ToolId, path: Pt[]): S;
  /** Whether an outline's point is a corner; and it made one, or smooth again. Null if it has no such thing. */
  corner?(shape: S, grip: string): boolean | null;
  turn?(shape: S, grip: string, corner: boolean): S;
  addPoint?(shape: S, at: Pt, u: number): S | null;
  dropPoint?(shape: S, grip: string): S | null;
  /** A point nobody can see, only work out; or back again. */
  hidePoint?(shape: S, grip: string): S;
}
export const EDGES: Record<string, string> = { w: 'Left edge', e: 'Right edge', n: 'Top edge', s: 'Bottom edge', nw: 'Top left corner', ne: 'Top right corner', sw: 'Bottom left corner', se: 'Bottom right corner' };
export const WAYS: Record<string, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
/** The eight grips of a box. */
export const boxGrips = (x0: number, y0: number, x1: number, y1: number, only = Object.keys(EDGES)): Grip[] =>
  only.map((id) => ({ id, name: EDGES[id]!, way: WAYS[id]!, at: [id.includes('w') ? x0 : id.includes('e') ? x1 : (x0 + x1) / 2, id.includes('n') ? y0 : id.includes('s') ? y1 : (y0 + y1) / 2] }));
/** A spot turned about another, so many degrees clockwise as it's seen. */
export const spun = ([x, y]: Pt, [a, b]: Pt, by: number): Pt => { const t = (by * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t); return [a + (x - a) * c - (y - b) * s, b + (x - a) * s + (y - b) * c]; };
export const hold = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
