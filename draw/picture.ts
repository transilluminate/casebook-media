/**
 * An image or a clip, to draw on. Units are pixels of the whole picture; the format's are fractions of it. On a clip, an
 * outline's place depends on the frame, and so does anything else's that has been given places. `moving` holds where the
 * clip has carried each (draw/track.js), if that's known yet. What's kept is every place a shape has been put. What's
 * drawn and taken hold of is the shape as it is on this frame: `now` turns the one into the other, and `put` turns it back.
 */
import type { ClipItem, Combined, ImageItem, PictureShape as Plain } from '../format/schema.ts';
import type { Drawn } from '../format/tree.ts';
import { bent, curved, handlesAt, isCorner, pull, shifted, turn } from './bend.ts';
import { covers } from './combine.ts';
import { span, steady } from './label.ts';
import { based, isOn, isKeyed, isPlaced, placedAt, stopped, whereOf, type Keyed, type Where } from './place.ts';
import { TIP, TURN, boxGrips, hold, spun, type Grip, type Hold, type Look, type Plays, type Pt, type Surface, type ToolId } from './surface.ts';
import { FONT, ON_SCAN, PIN_ROOM, TISSUE, badge, colourOf, dashes, esc, gripsSvg, headOf, pin, r2, roomFor, wordsSvg } from './svg.ts';
import { PER, controls, curve, resample } from './track.js';

/** Any one thing drawn: a combined shape is one, whatever's in it. */
export type PictureShape = Plain | Combined;
type Outline = Extract<PictureShape, { shape: 'outline' }>;
type Framed = Extract<Plain, { shape: 'box' | 'ellipse' | 'text' }>;
type Box4 = [number, number, number, number];
type Marks = Drawn<PictureShape>[];
export interface Moving {
  /** An outline's curve on each frame, in pixels; and where anything else is. */
  paths(s: Outline): Pt[][] | undefined; places(s: Keyed): Where[] | undefined;
  /** The same as it last was, for a shape that's changed since. */
  last?(id: string): Pt[][] | Where[] | undefined;
}
const NOWHERE: Moving = { paths: () => undefined, places: () => undefined }, rings = new WeakMap<Where[], Pt[][]>();
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Which ends of it have an arrowhead, if it's a line with any. */
export const headsOf = (s: { shape: string }) => ('heads' in s && s.heads) as 'end' | 'start' | 'both' | undefined;
/** The spot so far back along a line from its end, and what's left of the line. */
const back = (p: Pt[], by: number): { at: Pt; rest: Pt[] } => { for (let i = p.length - 1; i > 0; i--) { const [a, b] = [p[i - 1]!, p[i]!], l = far(a, b); if (l >= by) { const at: Pt = [b[0] + ((a[0] - b[0]) * by) / (l || 1), b[1] + ((a[1] - b[1]) * by) / (l || 1)]; return { at, rest: [...p.slice(0, i), at] }; } by -= l; } return { at: p[0]!, rest: p.slice(0, 1) }; };
/** An arrowhead `l` long at the end of a line. It's in line with the last of it, so it sits right on a curve too. */
const headAt = (p: Pt[], l: number): string => { const [x, y] = p.at(-1)!, { at } = back(p, l), d = far(at, [x, y]) || 1, [a, b] = [(x - at[0]) / d, (y - at[1]) / d], q = (f: number, s: number) => `${r2(x - a * f * l - b * s * l)} ${r2(y - b * f * l + a * s * l)}`; return `M${r2(x)} ${r2(y)}L${q(1, 0.42)}L${q(0.8, 0)}L${q(1, -0.42)}Z`; };

export function pictureSurface(item: Pick<ImageItem | ClipItem, 'kind' | 'media' | 'view'>, kept: Marks, frame = 0, moving: Moving = NOWHERE, mix = 0): Surface<PictureShape> {
  const W = item.media.width, H = item.media.height, crop = item.view?.crop ?? [0, 0, 1, 1], view: Surface<PictureShape>['view'] = [crop[0] * W, crop[1] * H, crop[2] * W, crop[3] * H], clip = item.kind === 'clip', paths = moving.paths, nearest = (keys: object) => Object.keys(keys).map(Number).reduce((a, b) => (Math.abs(b - frame) < Math.abs(a - frame) ? b : a));
  /** A shape as it is on this frame, and one that's been changed here back among its places. */
  const now = <S extends PictureShape>(s: S): S => (isKeyed(s) ? placedAt(s, s.keys[frame] ?? moving.places(s)?.[frame] ?? s.keys[nearest(s.keys)]!) as S : s);
  const put = (was: PictureShape, next: PictureShape): PictureShape => (isKeyed(was) && isPlaced(next) ? based({ ...next, keys: { ...was.keys, [frame]: whereOf(next) } } as Keyed) : next);
  const marks: Marks = clip ? kept.filter((m) => isOn(m.shape, frame)).map((m) => (isKeyed(m.shape) ? { ...m, shape: now(m.shape) } : m)) : kept, trim = (item.view as ClipItem['view'])?.trim;
  const px = ([x, y]: Pt): Pt => [x * W, y * H], fr = ([x, y]: Pt): Pt => [r4(hold(x / W, 0, 1)), r4(hold(y / H, 0, 1))], wide = W / H;
  /** An outline's points on this frame, in pixels: as set by hand, as carried here, or till that's worked out, as last set. */
  const points = (s: Outline): Pt[] => {
    if (s.keys[frame]) return s.keys[frame]!.map(px);
    const p = paths(s)?.[frame]; if (p) return controls(p, s.closed);
    return s.keys[nearest(s.keys)]!.map(px);
  };
  /** Its line on every frame, if it moves: as it last was, if it's only just been changed. */
  const runOf = (s: PictureShape): Pt[][] | undefined => {
    if (!clip || !(s.shape === 'outline' || isKeyed(s))) return undefined; const run = (s.shape === 'outline' ? moving.paths(s) : moving.places(s)) ?? moving.last?.(s.id); if (!run?.length || Array.isArray(run[0]) !== (s.shape === 'outline')) return undefined;
    if (s.shape === 'outline') return run as Pt[][]; const had = rings.get(run as Where[]); if (had) return had;
    const made = (run as Where[]).map((w) => { const at = placedAt(s, w); return at.shape === 'box' || at.shape === 'ellipse' ? resample(covers(stopped(at), wide)[0]![0]!.map(px), 48, true) as Pt[] : [px(at.at)]; }); rings.set(run as Where[], made); return made;
  },
  /** The frames of it that count: those that play, and that the shape's there for. What it does on the rest is nobody's concern. */
  ends = (run: Pt[][], s: PictureShape): [number, number] => { const [a, b] = trim ?? [0, run.length - 1], on = 'frames' in s ? s.frames : undefined, both: [number, number] = [Math.max(a, on?.[0] ?? a), Math.min(b, on?.[1] ?? b)]; return both[0] <= both[1] ? both : [a, b]; };
  /** Any shape as one line of points, and whether it closes. */
  const lineOf = (s: PictureShape): { p: Pt[]; closed: boolean; curved: boolean } => {
    if (s.shape === 'outline') return { p: (!s.keys[frame] && paths(s)?.[frame]) || curve(points(s), s.closed), closed: s.closed, curved: true };
    if (s.shape === 'line' || s.shape === 'area') { const closed = s.shape === 'area'; return { p: bent(s, closed).map(px), closed, curved: curved(s) }; }
    if (s.shape === 'text') { const { c, r, turn } = frameOf(s); return { p: ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([x, y]) => spun([c[0] + x * r[0], c[1] + y * r[1]], c, turn)), closed: true, curved: false }; }
    if (s.shape !== 'point') return { p: covers(s, wide).flatMap((p) => p[0]!).map(px), closed: true, curved: false };
    return { p: [px(s.at)], closed: false, curved: false };
  };
  const d = (p: Pt[], closed = false) => `M${p.map((q) => `${r2(q[0])} ${r2(q[1])}`).join('L')}${closed ? 'Z' : ''}`;
  /** Every edge it has: several for a combined shape in more than one piece, or with holes. */
  const edgesOf = (s: PictureShape): Pt[][] => (s.shape === 'group' ? covers(s, wide).flat().map((r) => r.map(px)) : [lineOf(s).p]);
  /** The point a grip is, or is a handle of. */
  const ofPoint = (grip: string) => Number(/^\d+/.exec(grip)?.[0] ?? NaN), bends = (s: PictureShape): s is Extract<Plain, { shape: 'area' | 'line' }> => s.shape === 'area' || s.shape === 'line';
  const n = (s: PictureShape) => (s.shape === 'outline' ? Object.values(s.keys)[0]!.length : 'points' in s ? s.points.length : 0);

  // ---- Boxes round things. A box, an oval or some text has one that turns with it: its middle, half its width and height, and by how much.
  const frameOf = (s: Framed): { c: Pt; r: Pt; turn: number } => { if (s.shape === 'ellipse') return { c: px(s.at), r: px(s.r), turn: s.turn ?? 0 }; if (s.shape === 'text') { const [w, h] = roomFor(s.text), k = (s.size * H) / 2; return { c: px(s.at), r: [(w + 0.24) * k, h * k], turn: s.turn ?? 0 }; } const [a, b] = [px(s.from), px(s.to)]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r: [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2], turn: s.turn ?? 0 }; };
  const isFramed = (s: PictureShape): s is Framed => s.shape === 'box' || s.shape === 'ellipse' || s.shape === 'text';
  const framed = <S extends Framed>(s: S, c: Pt, r: Pt, turn: number): S => {
    const { turn: _, ...rest } = s, t = Math.round((((turn % 360) + 360) % 360) * 10) / 10 % 360, by = t ? { turn: t } : {}, at = ([x, y]: Pt): Pt => (t ? [r4(x / W), r4(y / H)] : fr([x, y]));
    // Text is as big as its type is.
    if (s.shape === 'text') return { ...rest, at: fr(c), size: Math.round(hold((s.size * r[1]) / frameOf(s).r[1], 0.01, 1) * 1e5) / 1e5, ...by } as unknown as S;
    return (s.shape === 'ellipse' ? { ...rest, at: fr(c), r: fr(r), ...by } : { ...rest, from: at([c[0] - r[0], c[1] - r[1]]), to: at([c[0] + r[0], c[1] + r[1]]), ...by }) as unknown as S;
  };
  const extent = (s: PictureShape): Box4 => { const p = lineOf(s).p; return p.length ? [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))] : [0, 0, 0, 0]; };
  const middle = (s: PictureShape): Pt => { if (isFramed(s)) return frameOf(s).c; const [a, b, c, e] = extent(s); return [(a + c) / 2, (b + e) / 2]; };

  // ---- Every way of moving, sizing, turning and flipping goes through here, whatever the shape
  /** `f` says where each spot goes; the rest is what that does to something that's kept as a size and a turn. Nothing's kept on the picture yet. */
  interface Way { by?: number; flip?: boolean; size?: Pt }
  const loose = ([x, y]: Pt): Pt => [x / W, y / H];
  const mapped = (s: PictureShape, f: (q: Pt) => Pt, way: Way = {}): PictureShape => {
    if (s.shape === 'group') return { ...s, children: s.children.map((c) => mapped(c as PictureShape, f, way)) } as Combined;
    if (s.shape === 'point') return { ...s, at: loose(f(px(s.at))) };
    if (isFramed(s)) { const { c, r, turn } = frameOf(s), [kx, ky] = way.size ?? [1, 1], to = f(c), h: Pt = [r[0] * kx, r[1] * ky], t = (way.flip ? -turn : turn) + (way.by ?? 0), { turn: _, ...rest } = s; return (s.shape === 'text' ? { ...rest, at: loose(to), size: s.size * ky, ...(t && { turn: t }) } : s.shape === 'ellipse' ? { ...rest, at: loose(to), r: loose(h), ...(t && { turn: t }) } : { ...rest, from: loose([to[0] - h[0], to[1] - h[1]]), to: loose([to[0] + h[0], to[1] + h[1]]), ...(t && { turn: t }) }) as PictureShape; }
    if (s.shape === 'outline') return { ...s, keys: { ...s.keys, [frame]: points(s).map((q) => loose(f(q))) } };
    const handles = s.handles && Object.fromEntries(Object.entries(s.handles).map(([i, h]) => { const q = px(s.points[Number(i)]!), at = f(q), end = (x: number, y: number): Pt => { const e = f([q[0] + x * W, q[1] + y * H]); return [Math.round(((e[0] - at[0]) / W) * 1e5) / 1e5, Math.round(((e[1] - at[1]) / H) * 1e5) / 1e5]; }; return [i, [...end(h[0], h[1]), ...end(h[2], h[3])] as [number, number, number, number]]; }));
    return { ...s, points: s.points.map((q) => loose(f(px(q)))), ...(handles && { handles }) };
  };
  /** What must stay on the picture: every point, but only the middle of an oval or of a turned box. */
  const spots = (s: PictureShape): Pt[] => (s.shape === 'group' ? s.children.flatMap((c) => spots(c as PictureShape)) : s.shape === 'point' ? [px(s.at)] : s.shape === 'text' ? lineOf(s).p : isFramed(s) ? (s.shape === 'box' && !s.turn ? [px(s.from), px(s.to)] : [frameOf(s).c]) : (s.shape === 'outline' ? s.keys[frame]! : s.points).map(px));
  /** Rounded, and slid back on if it went over an edge, so it's never squashed against one. */
  const landed = (s: PictureShape): PictureShape => {
    const p = spots(s), off = (k: 0 | 1, most: number) => { const lo = Math.min(...p.map((q) => q[k])), hi = Math.max(...p.map((q) => q[k])); return lo < 0 ? -lo : hi > most ? Math.max(most - hi, -lo) : 0; }, [x, y] = p.length ? [off(0, W), off(1, H)] : [0, 0], put = (q: Pt): Pt => fr([q[0] * W + x, q[1] * H + y]);
    const down = (n: PictureShape): PictureShape => {
      if (n.shape === 'group') return { ...n, children: n.children.map((c) => down(c as PictureShape)) } as Combined;
      if (n.shape === 'point') return { ...n, at: put(n.at) };
      if (isFramed(n)) { const { c, r, turn } = frameOf(n); return framed(n, [c[0] + x, c[1] + y], r, turn); }
      return n.shape === 'outline' ? { ...n, keys: { ...n.keys, [frame]: n.keys[frame]!.map(put) } } : { ...n, points: n.points.map(put) };
    };
    return down(s);
  };
  /** How the box round something changes as one of its grips is dragged, the other side staying put. room: how wide and how tall it could be, in proportion. */
  const dragged = ([x0, y0, x1, y1]: Box4, grip: string, [dx, dy]: Pt, even: boolean, room: Pt = [Infinity, Infinity]): Box4 => {
    const least = 2, w = Math.max(1e-6, x1 - x0), h = Math.max(1e-6, y1 - y0), has = (c: string) => grip.includes(c); let nw = Math.max(least, w + (has('e') ? dx : has('w') ? -dx : 0)), nh = Math.max(least, h + (has('s') ? dy : has('n') ? -dy : 0));
    if (even && grip.length === 2) { const k = Math.min(Math.max(nw / w, nh / h, least / Math.min(w, h)), room[0] / w, room[1] / h); [nw, nh] = [w * k, h * k]; }
    return [has('w') ? x1 - nw : x0, has('n') ? y1 - nh : y0, has('w') ? x1 : x0 + nw, has('n') ? y1 : y0 + nh];
  };

  const step = Math.max(W, H) / 600;
  /** Which way a pin's head is from its spot: as someone's put it, or else up and to the right, if there's room there wherever it goes. */
  const leanOf = (s: Extract<Plain, { shape: 'point' }>, fit: number): number => {
    if (s.lean !== undefined) return s.lean; const [x, y] = px(s.at), run = runOf(s), [x0, y0, x1, y1] = run ? span(run, ends(run, s)) : [x, y, x, y], room = PIN_ROOM * fit, left = x1 + room > view[0] + view[2] && x0 - room > view[0], down = y0 - room < view[1] && y1 + room < view[1] + view[3];
    return down ? (left ? 225 : 135) : left ? 315 : 45;
  }, whole = (deg: number) => Math.round(((deg % 360) + 360) % 360) % 360;
  const grips = (s: PictureShape, how: Hold = {}): Grip[] => {
    if (s.shape === 'point') return [{ id: TIP, name: 'Tip', at: px(s.at) }];
    if (s.shape === 'line' || (s.shape === 'outline' && !s.closed) || (how.points && !isFramed(s) && s.shape !== 'group')) return pointGrips(s, how.grip);
    const { c, r, turn } = isFramed(s) ? frameOf(s) : { c: [0, 0] as Pt, r: [0, 0] as Pt, turn: 0 }, [x0, y0, x1, y1] = isFramed(s) ? [c[0] - r[0], c[1] - r[1], c[0] + r[0], c[1] + r[1]] : extent(s); if (x0 === x1 && y0 === y1) return [];
    // Text only comes in proportion. And one of several parts can be turned, so all that's the same whichever way they face is to size them evenly.
    const g = boxGrips(x0!, y0!, x1!, y1!, s.shape === 'group' || s.shape === 'text' ? ['nw', 'ne', 'sw', 'se'] : undefined).map((q) => (turn ? { ...q, at: spun(q.at, c, turn), way: (q.way! + turn) % 360 } : q)); if (!how.u) return g;
    // Over it, or under it where there's no room, or failing that inside.
    const m: Pt = [(x0! + x1!) / 2, (y0! + y1!) / 2], far = 30 * how.u, edge = 12 * how.u, stalk = ([a, b]: [number, number]) => ({ id: TURN, name: 'Turn', at: spun([m[0], b], c, turn), from: spun([m[0], a], c, turn) }), seen = ({ at: [x, y] }: { at: Pt }) => x > view[0] + edge && y > view[1] + edge && x < view[0] + view[2] - edge && y < view[1] + view[3] - edge;
    const all = [stalk([y0!, y0! - far]), stalk([y1!, y1! + far]), stalk([y0!, y0! + far])]; return [...g, all.find(seen) ?? all[2]!];
  };
  const pointGrips = (s: Extract<Plain, { shape: 'area' | 'line' | 'outline' }>, grip?: string | null): Grip[] => {
    const hid = new Set('hidden' in s ? s.hidden : []);
    const all = (s.shape === 'outline' ? points(s) : s.points.map(px)).map((at, i) => ({ id: String(i), name: `Point ${i + 1}${hid.has(i) ? ' (can’t be seen)' : ''}`, at, hidden: hid.has(i) } as Grip)), k = grip ? ofPoint(grip) : NaN, one = all[k];
    if (!one || !bends(s)) return all;
    const h = handlesAt(s, k, s.shape === 'area'), arm = (after: boolean): Grip[] => { const [x, y] = after ? [h[2], h[3]] : [h[0], h[1]]; return x || y ? [{ id: `${k}${after ? '>' : '<'}`, name: `Point ${k + 1}, handle ${after ? 'after' : 'before'} it`, at: [one.at[0] + x * W, one.at[1] + y * H], from: one.at }] : []; };
    return [...all.slice(0, k + 1), ...arm(false), ...arm(true), ...all.slice(k + 1)];
  };
  /** The same change to an outline's points on every frame set by hand, so they still match up. */
  const everyKey = (s: Outline, work: (p: Pt[]) => Pt[]): Outline => ({ ...s, keys: Object.fromEntries(Object.entries(s.keys).map(([k, p]) => [k, work(p)])) });
  const withHidden = <T extends PictureShape>(s: T, h: number[]): T => { const { hidden: _, ...rest } = s as T & { hidden?: number[] }; return (h.length ? { ...rest, hidden: h.sort((a, b) => a - b) } : rest) as T; };

  /** Small, medium and large type, by the part of the picture that's on show. */
  const sizes = [0.036, 0.055, 0.085].map((k) => (k * Math.min(view[2], view[3])) / H) as [number, number, number];
  /** An arrow is a line with a head on it. On a clip it goes from each place it's put to the next. */
  const bare = (s: PictureShape) => Object.fromEntries(Object.entries(s).filter(([k]) => !['shape', 'from', 'to', 'at', 'r', 'turn', 'keys', 'moves', 'points', 'smooth', 'handles', 'closed'].includes(k))) as { id: string };
  /** About as many points as a line drawn by hand has. */
  const enough = (long: number, closed: boolean) => Math.round(hold(long / (Math.max(W, H) / 28), closed ? 8 : 5, closed ? 22 : 16)), length = (p: Pt[], closed: boolean) => p.reduce((t, q, i) => t + (i || closed ? far(q, p.at(i - 1)!) : 0), 0);
  /** Points for a curve that turns at each of these corners: some along every side, so it doesn't swing wide of them. */
  const cornered = (p: Pt[], closed: boolean, like = p): Pt[] => { const step = length(like, closed) / (closed ? 14 : 8); return p.flatMap((a, i) => { if (!closed && i === p.length - 1) return [a]; const b = p[(i + 1) % p.length]!, n = Math.max(1, Math.round(far(like[i]!, like[(i + 1) % p.length]!) / step)); return Array.from({ length: n }, (_, k): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }); };
  const loosely = (p: Pt[]): Pt[] => p.map(([x, y]) => [r4(x / W), r4(y / H)]);
  /** An oval or a box as an outline, wherever it's been put. */
  const outlined = (s: Extract<Plain, { shape: 'box' | 'ellipse' }>, moves: Outline['moves']): Outline => {
    const keys = isKeyed(s) ? s.keys : { [frame]: whereOf(s) }, ring = (w: Where): Pt[] => { const { c, r, turn } = frameOf(placedAt(s, w)), at = (x: number, y: number) => spun([c[0] + x * r[0], c[1] + y * r[1]], c, turn); return s.shape === 'box' ? [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] : Array.from({ length: 10 }, (_, i) => at(Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5))); }, like = ring(Object.values(keys)[0]!);
    return { ...bare(s), shape: 'outline', closed: true, moves, keys: Object.fromEntries(Object.entries(keys).map(([f, w]) => [f, loosely(s.shape === 'box' ? cornered(ring(w), true, like) : ring(w))])) };
  };
  const plays = (s: PictureShape): { does: Plays; could: Plays[] } => { const does: Plays = s.shape === 'outline' ? s.moves : isKeyed(s) ? s.moves : 'stay'; return { does, could: (['bend', 'whole', 'still', 'stay'] as const).filter((x) => x !== 'bend' || does === 'bend' || !(s.shape === 'point' || s.shape === 'text' || headsOf(s))) }; };
  const playing = (s: PictureShape, how: Plays): PictureShape => {
    if (plays(s).does === how || s.shape === 'group') return s;
    if (how === 'stay') return s.shape === 'outline' ? { ...bare(s), shape: s.closed ? 'area' : 'line', points: points(s).map(fr), smooth: true } as PictureShape : stopped(now(s) as Keyed);
    if (s.shape === 'outline') return { ...s, moves: how };
    if (isPlaced(s)) return how !== 'bend' ? { ...s, moves: how, keys: isKeyed(s) ? s.keys : { [frame]: whereOf(s) } } as PictureShape : s.shape === 'box' || s.shape === 'ellipse' ? outlined(s, how) : s;
    // Something drawn to stay put. A curve goes through the same points; anything else is given as many as it needs.
    const closed = s.shape === 'area', same = !!s.smooth && !s.handles && s.points.length >= (closed ? 4 : 2), line = bent(s, closed).map(px), { hidden, ...rest } = bare(s) as { id: string; hidden?: number[] };
    return { ...rest, ...(same && hidden && { hidden }), shape: 'outline', closed, moves: how, keys: { [frame]: same ? s.points : (curved(s) ? resample(line, enough(length(line, closed), closed), closed) as Pt[] : cornered(line, closed)).map(fr) } } as PictureShape;
  };
  const arrow = (p: Pt[]): PictureShape => (clip ? { id: '', shape: 'outline', closed: false, heads: 'end', moves: 'still', keys: { [frame]: p.map(fr) } } : { id: '', shape: 'line', heads: 'end', points: p.map(fr) });

  const one = (m: Marks[number], look: Look) => {
    const s = m.shape, { u } = look, k = look.fit ?? u, tone = colourOf(ON_SCAN, m), lit = !!look.lit?.has(m.id), chosen = look.chosen.has(m.id), { p, closed, curved } = lineOf(s), heads = headsOf(s), l = heads || k < u ? k : Math.sqrt(k * u), wide = (chosen || lit ? 3.4 : 2.4) * l, edges = edgesOf(s);
    // l: an edge gets thicker with the picture too, but by less, since close up is where it's traced along.
    // Everything it had was cut away, or nothing overlapped.
    if (!edges.length) return '';
    // On something that moves, its number goes by where it is on every frame, so that it doesn't dart about.
    const run = runOf(s), held = look.held === m.id && s.shape !== 'point', [hx, hy] = held ? (run ? span(run, ends(run, s)) : extent(s)) : [0, 0], numbered = mix < 0.6 && m.n !== null && (s.shape !== 'text' || !marks.some((x) => x.owner === m.owner && x.shape.shape !== 'text'));
    const hid = new Set('hidden' in s ? s.hidden : []), per = curved ? PER : 1, c = n(s), inside = chosen ? ' class="chosen"' : '';
    let out = '';
    const tip = (chosen || lit ? 17 : 15) * k;
    if (s.shape === 'text') { const { c, r, turn } = frameOf(s); out = `<rect x="${r2(c[0] - r[0])}" y="${r2(c[1] - r[1])}" width="${r2(r[0] * 2)}" height="${r2(r[1] * 2)}"${turn ? ` transform="rotate(${r2(turn)} ${r2(c[0])} ${r2(c[1])})"` : ''} fill="transparent" stroke="${chosen || lit ? '#fff' : 'none'}" stroke-width="${r2(u)}"/>${wordsSvg(s.text, c, s.size * H, tone, turn)}`; }
    else if (s.shape === 'point') {
      const [x, y] = p[0]!; out = `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(12 * u)}" fill="transparent"/>${pin(x, y, leanOf(s, k), numbered ? m.n! + 1 : null, k, tone, chosen || lit ? '#fff' : '', '#1d1b18')}`;
    }
    else {
      const fill = closed && mix > 0.01 ? `fill="${TISSUE[m.tissue ?? 'other']![1]}" fill-opacity="${r2(mix * 0.9)}"` : closed && (m.fill || (m.fill !== false && (chosen || lit))) ? `fill="${tone}" fill-opacity="${m.fill ? '.3' : '.12'}"` : `fill="${closed ? 'transparent' : 'none'}"`;
      out = `<path d="${edges.map((e) => d(e, closed)).join('')}" ${fill} fill-rule="evenodd" stroke="transparent" stroke-width="${r2(Math.max(18 * u, wide + 4 * u))}"/>`;
      // Stretch by stretch where some of it can't be seen; those parts are dashed.
      const runs: { p: Pt[]; dash: boolean }[] = [];
      if (!hid.size) for (const e of edges) runs.push({ p: closed ? [...e, e[0]!] : e, dash: false });
      else for (let q = 0; q < (closed ? c : c - 1); q++) {
        const dash = hid.has(q) && hid.has((q + 1) % c), seg = Array.from({ length: per + 1 }, (_, j) => p[(q * per + j) % p.length]!), last = runs.at(-1);
        if (last?.dash === dash) last.p.push(...seg.slice(1)); else runs.push({ p: seg, dash });
      }
      // The line stops inside an arrowhead, so the tip is a point and not the line's end.
      if (heads && runs.length) { const [a, z] = [runs[0]!, runs.at(-1)!]; if (heads !== 'end') a.p = back([...a.p].reverse(), tip * 0.7).rest.reverse(); if (heads !== 'start') z.p = back(z.p, tip * 0.7).rest; }
      const points = !heads ? '' : (heads === 'end' ? '' : headAt([...p].reverse(), tip)) + (heads === 'start' ? '' : headAt(p, tip));
      // With no line of its own, it still has one while it's chosen or pointed at.
      if (m.line !== 'none' || !closed) for (const [w, col] of [[wide + 2.4 * l, 'rgb(0 0 0/.7)'], [wide, tone]] as const) out += runs.map((r) => `<path d="${d(r.p)}" fill="none" stroke="${col}" stroke-width="${r2(w)}" stroke-linejoin="round"${r.dash ? ` stroke-linecap="round" stroke-dasharray="${r2(5 * l)} ${r2(8 * l)}"` : dashes(m.line, 3.4 * l) || ' stroke-linecap="round"'}/>`).join('') + (points && `<path d="${points}" fill="${col}" stroke="${col}" stroke-width="${r2(w - wide + 0.6 * k)}" stroke-linejoin="round"/>`);
    }
    // An arrow's number is at the end it doesn't point with, or halfway along if it points with both.
    const tail = ((): Pt | null => { if (!heads) return null; const [a, z] = [p[0]!, p.at(-1)!]; if (heads === 'both') { const m = p[p.length >> 1]!, q = p.length === 2 ? [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2] as Pt : m, l = far(a, z) || 1, n: Pt = [(z[1] - a[1]) / l, (a[0] - z[0]) / l], over = run?.slice(ends(run, s)[0], ends(run, s)[1] + 1).reduce((t, r): Pt => [t[0] + r.at(-1)![1] - r[0]![1], t[1] + r[0]![0] - r.at(-1)![0]], [0, 0] as Pt) ?? n, up = (n[0] * over[0] + n[1] * over[1] < 0 ? -1 : 1) * (over[1] > 0 ? -1 : 1); return [q[0] + n[0] * 17 * k * up, q[1] + n[1] * 17 * k * up]; } const q = heads === 'end' ? [...p].reverse() : p, e = q.at(-1)!, { at } = back(q, 12 * k), l = far(at, e) || 1; return [e[0] + ((e[0] - at[0]) / l) * 17 * k, e[1] + ((e[1] - at[1]) / l) * 17 * k]; })();
    const top = tail ?? (run && s.shape !== 'text' ? steady(run, ends(run, s), !!trim && ends(run, s).join() === trim.join(), view, Math.max(W, H))(frame) : p.reduce((a, b) => (b[1] < a[1] ? b : a))), bx = hold(tail ? top[0] : held ? hx - 14 * k : top[0], view[0] + 12 * k, view[0] + view[2] - 12 * k), by = hold(tail ? top[1] : held ? hy - 14 * k : top[1] - (chosen ? 20 * k : 0), view[1] + 12 * k, view[1] + view[3] - 12 * k);
    return `<g data-id="${esc(m.id)}"${inside}${look.lit && !lit ? ' opacity=".45"' : ''}>${out}${numbered && s.shape !== 'point' ? badge(bx, by, m.n! + 1, k, tone, '#1d1b18') : ''}</g>`;
  };
  /** A part of a combined shape that's being worked on: its own edge, thin and dashed, over the whole. It's what's taken hold of there. */
  const part = (m: Marks[number], look: Look) => {
    const { u } = look, on = look.chosen.has(m.id), lit = !!look.lit?.has(m.id), tone = colourOf(ON_SCAN, m), line = edgesOf(m.shape).map((e) => d(e, true)).join('');
    return `<g data-id="${esc(m.id)}" data-part=""${on ? ' class="chosen"' : ''}><path d="${line}" fill="${on || lit ? tone : 'transparent'}" fill-opacity="${on || lit ? '.16' : '0'}" fill-rule="evenodd" stroke="transparent" stroke-width="${r2(14 * u)}"/><path d="${line}" fill="none" stroke="rgb(0 0 0/.7)" stroke-width="${r2((on ? 4.6 : 3.2) * u)}"/><path d="${line}" fill="none" stroke="${on ? tone : '#fff'}" stroke-width="${r2((on ? 2.6 : 1.4) * u)}"${on ? '' : ` stroke-dasharray="${r2(5 * u)} ${r2(4 * u)}"`}/></g>`;
  };
  /** The box round something that isn't one, for its grips to sit on. */
  const frame4 = (s: PictureShape, look: Look, g: Grip[]) => { if (isFramed(s) || !g.some((q) => q.id === 'nw')) return ''; const [x0, y0, x1, y1] = extent(s), at = `x="${r2(x0)}" y="${r2(y0)}" width="${r2(x1 - x0)}" height="${r2(y1 - y0)}" fill="none" pointer-events="none"`; return `<rect ${at} stroke="rgb(0 0 0/.6)" stroke-width="${r2(2.4 * look.u)}"/><rect ${at} stroke="#fff" stroke-width="${r2(look.u)}"/>`; };
  const name = (m: Marks[number], u: number) => {
    const s = m.shape; if (!m.first || s.shape === 'text') return '';
    const { p } = lineOf(s), x = p.reduce((a, q) => a + q[0], 0) / p.length, y = p.reduce((a, q) => a + q[1], 0) / p.length, w = (m.label.length * 7.4 + 18) * u;
    return `<g opacity="${r2(hold((mix - 0.6) * 4, 0, 1))}" pointer-events="none"><rect x="${r2(x - w / 2)}" y="${r2(y - 12 * u)}" width="${r2(w)}" height="${r2(24 * u)}" rx="${r2(6 * u)}" fill="rgb(0 0 0/.78)"/><text x="${r2(x)}" y="${r2(y + 5 * u)}" font-size="${r2(14 * u)}" font-weight="700" text-anchor="middle" fill="#fff" ${FONT}>${esc(m.label)}</text></g>`;
  };

  const move: Surface<PictureShape>['move'] = (s, grip, [dx, dy], { free, even, fit = step } = {}) => {
      if (!grip) return landed(mapped(s, ([x, y]) => [x + dx, y + dy]));
      // The tip goes just where it's dragged. Its head stays as near where it was as it can, so going round it turns the pin, and going off draws it along.
      if (s.shape === 'point') { const [x, y] = px(s.at), head = headOf(leanOf(s, fit), fit), at = fr([x + dx, y + dy]), [a, b] = px(at), to: Pt = [x + head[0] - a, y + head[1] - b], deg = (Math.atan2(to[0], -to[1]) * 180) / Math.PI; return { ...s, at, lean: whole(even ? Math.round(deg / 45) * 45 : deg) }; }
      if (/[<>]$/.test(grip) && bends(s)) { const i = ofPoint(grip), after = grip.endsWith('>'), h = handlesAt(s, i, s.shape === 'area'); return pull(s, i, after, [(after ? h[2] : h[0]) + dx / W, (after ? h[3] : h[1]) + dy / H], s.shape === 'area', wide, free); }
      const room = (x0: number, y0: number, x1: number, y1: number): Pt => [grip.includes('w') ? x1 : W - x0, grip.includes('n') ? y1 : H - y0];
      if (isFramed(s)) {
        // Along its own sides, whichever way it's turned.
        const { c, r, turn } = frameOf(s), [x0, y0, x1, y1] = dragged([-r[0], -r[1], r[0], r[1]], grip, spun([dx, dy], [0, 0], -turn), !!even || s.shape === 'text', turn ? undefined : room(c[0] - r[0], c[1] - r[1], c[0] + r[0], c[1] + r[1])), [mx, my] = spun([(x0 + x1) / 2, (y0 + y1) / 2], [0, 0], turn), at: Pt = [c[0] + mx, c[1] + my], half: Pt = [(x1 - x0) / 2, (y1 - y0) / 2];
        if (s.shape === 'box' && !turn) { const lo = fr([at[0] - half[0], at[1] - half[1]]), hi = fr([at[0] + half[0], at[1] + half[1]]); return { ...s, from: lo, to: hi }; }
        return framed(s, at, half, turn);
      }
      if (!/^\d/.test(grip)) {
        const was = extent(s), [x0, y0, x1, y1] = was, to = dragged(was, grip, [hold(dx, grip.includes('w') ? -x0 : -Infinity, grip.includes('e') ? W - x1 : Infinity), hold(dy, grip.includes('n') ? -y0 : -Infinity, grip.includes('s') ? H - y1 : Infinity)], !!even || s.shape === 'group', room(x0, y0, x1, y1)), size: Pt = [x1 > x0 ? (to[2] - to[0]) / (x1 - x0) : 1, y1 > y0 ? (to[3] - to[1]) / (y1 - y0) : 1];
        return landed(mapped(s, ([x, y]) => [to[0] + (x - x0) * size[0], to[1] + (y - y0) * size[1]], { size }));
      }
      if (s.shape === 'group') return s;
      const p = (s.shape === 'outline' ? points(s) : s.points.map(px)).map((q, i): Pt => fr(Number(grip) === i ? [q[0] + dx, q[1] + dy] : q));
      return s.shape === 'outline' ? { ...s, keys: { ...s.keys, [frame]: p } } : { ...s, points: p };
  };

  return {
    view, size: [W, H], step, tools: ['select', 'trace', 'area', ...(clip ? [] : ['anatomy' as const]), 'line', 'box', 'ellipse', 'point', 'pointer', 'text'], sizes, now, ...(clip && { plays, playing }),
    grips: (s, how) => grips(now(s), how), extent: (s) => extent(now(s)), middle: (s) => middle(now(s)),
    marks(look) {
      const held = marks.find((m) => m.id === look.held), up = new Map(marks.map((m) => [m.id, m.of])), open = new Set<string>(), size = (m: Marks[number]) => { const [a, b, c, e] = extent(m.shape); return (c - a) * (e - b); };
      // A combined shape shows its parts while it, or one of them, is chosen or pointed at. The smallest are on top, to be got at.
      for (const id of [...look.chosen, ...(look.lit ?? [])]) for (let x: string | undefined = marks.some((m) => m.of === id) ? id : up.get(id); x; x = up.get(x)) open.add(x);
      const parts = marks.filter((m) => m.of && open.has(m.of)).sort((a, b) => size(b) - size(a));
      return (mix > 0.01 ? `<rect x="${view[0]}" y="${view[1]}" width="${view[2]}" height="${view[3]}" opacity="${r2(mix * 0.74)}" pointer-events="none"/>` : '') + marks.filter((m) => !m.of).map((m) => one(m, look)).join('') + parts.map((m) => part(m, look)).join('')
        + (mix > 0.6 ? marks.map((m) => name(m, look.fit ?? look.u)).join('') : '') + (held && mix < 0.6 ? ((g) => frame4(held.shape, look, g) + gripsSvg(g, look.u, colourOf(ON_SCAN, held), look.grip))(grips(held.shape, look)) : '');
    },
    make(tool, path, u) {
      const a = path[0]!, z = path.at(-1)!, long = path.reduce((t, q, i) => t + (i ? far(q, path[i - 1]!) : 0), 0);
      if (tool === 'point') return { id: '', shape: 'point', at: fr(z) };
      // With nothing in it yet: it's typed where it is.
      if (tool === 'text') return { id: '', shape: 'text', at: fr(z), text: '', size: r4(sizes[1]) };
      if (long < 14 * u) return null;
      if (tool === 'pointer') return arrow([a, z]);
      const lo: Pt = [Math.min(a[0], z[0]), Math.min(a[1], z[1])], hi: Pt = [Math.max(a[0], z[0]), Math.max(a[1], z[1])];
      if (tool === 'box' || tool === 'trace') return { id: '', shape: 'box', from: fr(lo), to: fr(hi) };
      if (tool === 'ellipse') return { id: '', shape: 'ellipse', at: fr([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]), r: fr([(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2]) };
      const closed = tool === 'area', c = Math.round(hold(long / (Math.max(W, H) / 28), closed ? 8 : 5, closed ? 22 : 16)), p = resample(path, c, closed).map(fr);
      return clip ? { id: '', shape: 'outline', closed, moves: 'bend', keys: { [frame]: p } } : { id: '', shape: closed ? 'area' : 'line', points: p, smooth: true };
    },
    corners: (tool: ToolId, path: Pt[]): PictureShape => (clip ? { id: '', shape: 'outline', closed: tool !== 'line', moves: 'bend', keys: { [frame]: path.map(fr) } } : { id: '', shape: tool === 'line' ? 'line' : 'area', points: path.map(fr) }),
    ghost(given, u, hot, faint, fit = u) {
      const s = now(given); if (s.shape === 'point') return `<g pointer-events="none" opacity="${hot ? 0.9 : 0.5}">${pin(s.at[0] * W, s.at[1] * H, leanOf(s, fit), null, fit, '#fff', '', '#1d1b18')}</g>`;
      if (s.shape === 'text') return `<g pointer-events="none" opacity="${hot ? 0.9 : 0.6}">${wordsSvg(s.text, px(s.at), s.size * H, '#fff', s.turn)}</g>`;
      const { closed, p } = lineOf(s), heads = headsOf(s), line = edgesOf(s).map((e) => d(e, closed)).join('') + (heads && heads !== 'start' ? headAt(p, 15 * fit) : '') + (heads && heads !== 'end' ? headAt([...p].reverse(), 15 * fit) : '');
      if (faint) return `<g pointer-events="none"><path d="${line}" fill="none" stroke="#fff" stroke-opacity="${hot ? 1 : 0.5}" stroke-width="${r2((hot ? 2 : 1.2) * u)}"/></g>`;
      return `<g pointer-events="none"><path d="${line}" fill="${s.shape === 'box' || !closed ? 'none' : '#fff'}" fill-rule="evenodd" fill-opacity="${hot ? '.24' : '.08'}" stroke="rgb(0 0 0/.75)" stroke-width="${r2(4.6 * u)}"/><path d="${line}" fill="none" stroke="#fff" stroke-width="${r2((hot ? 2.8 : 2) * u)}" stroke-dasharray="${r2(7 * u)} ${r2(5 * u)}"/></g>`;
    },
    faded: (was, u, fit = u) => was.map(({ id, shape }) => { const m = kept.find((x) => x.id === id); return m ? `<g pointer-events="none" opacity=".35">${one({ ...m, shape: now(shape), n: null }, { u, fit, chosen: new Set() }).replace(/^<g data-id="[^"]*"/, '<g')}</g>` : ''; }).join(''),
    on: (s) => !clip || isOn(s, frame),
    trail(tool, path, u, fit = u) {
      const a = path[0]!, z = path.at(-1)!, look = `fill="none" stroke="${ON_SCAN.yellow}" stroke-width="${r2(2.6 * u)}" stroke-dasharray="${r2(6 * u)} ${r2(4 * u)}"`;
      if (tool === 'box' || tool === 'trace') return `<rect x="${r2(Math.min(a[0], z[0]))}" y="${r2(Math.min(a[1], z[1]))}" width="${r2(Math.abs(a[0] - z[0]))}" height="${r2(Math.abs(a[1] - z[1]))}" ${look}/>`;
      if (tool === 'pointer') return `<path d="${d([a, z])}" ${look}/>${far(a, z) > 14 * u ? `<path d="${headAt([a, z], 15 * fit)}" fill="${ON_SCAN.yellow}"/>` : ''}`;
      if (tool === 'ellipse') return `<ellipse cx="${r2((a[0] + z[0]) / 2)}" cy="${r2((a[1] + z[1]) / 2)}" rx="${r2(Math.abs(a[0] - z[0]) / 2)}" ry="${r2(Math.abs(a[1] - z[1]) / 2)}" ${look}/>`;
      return tool === 'point' || tool === 'text' ? '' : `<path d="${d(path)}" ${look}/>`;
    },
    start(tool: ToolId) {
      const c: Pt = [view[0] + view[2] / 2, view[1] + view[3] / 2], r = Math.min(view[2], view[3]) / 6, at = (x: number, y: number): Pt => [c[0] + x * r, c[1] + y * r];
      if (tool === 'point') return { id: '', shape: 'point', at: fr(c) };
      if (tool === 'text') return { id: '', shape: 'text', at: fr(c), text: '', size: r4(sizes[1]) };
      if (tool === 'pointer') return arrow([at(1, -1), c]);
      if (tool === 'box' || tool === 'trace') return { id: '', shape: 'box', from: fr(at(-1, -1)), to: fr(at(1, 1)) };
      if (tool === 'ellipse') return { id: '', shape: 'ellipse', at: fr(c), r: fr([r, r]) };
      const closed = tool === 'area', p = (closed ? Array.from({ length: 10 }, (_, i) => at(Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5))) : [-1, -0.5, 0, 0.5, 1].map((x) => at(x, 0))).map(fr);
      return clip ? { id: '', shape: 'outline', closed, moves: 'bend', keys: { [frame]: p } } : { id: '', shape: closed ? 'area' : 'line', points: p, smooth: true };
    },
    move: (s, grip, by, how) => put(s, move(now(s), grip, by, how)),
    along: (s, by) => ('keys' in s && s.keys ? Object.keys(s.keys).reduce<PictureShape>((t, f) => { const on = pictureSurface(item, [], Number(f)); return on.move(t, null, by); }, s) : landed(mapped(s, ([x, y]) => [x + by[0], y + by[1]]))),
    facing(given) { const s = now(given); return s.shape === 'point' ? leanOf(s, step) : isFramed(s) ? s.turn ?? 0 : null; },
    turned(s, by, on) {
      // A pin turns about its spot. Among others going round something, it stays the way up it was.
      if (s.shape === 'point' && !on) return { ...s, lean: whole(leanOf(now(s), step) + by) }; const about = on ?? middle(now(s)); return put(s, landed(mapped(now(s), (q) => spun(q, about, by), { by }))); },
    flipped(s, across, about = middle(now(s))) { return put(s, landed(mapped(now(s), ([x, y]) => (across ? [2 * about[0] - x, y] : [x, 2 * about[1] - y]), { flip: true }))); },
    sized(s, by, about = middle(now(s))) { return put(s, landed(mapped(now(s), ([x, y]) => [about[0] + (x - about[0]) * by, about[1] + (y - about[1]) * by], { size: [by, by] }))); },
    /** A box is its four corners; an oval, four points with the handles that make it one. If it moves, it's made an outline, so that it still can. */
    pointed(s) {
      if (s.shape === 'area' || (s.shape === 'outline' && s.closed)) return s; if (!isFramed(s) || s.shape === 'text') return null; if (isKeyed(s)) return outlined(s, s.moves); const { c, r, turn } = frameOf(s), { shape } = s, at = (x: number, y: number) => spun([c[0] + x * r[0], c[1] + y * r[1]], c, turn), was = bare(s);
      if (shape === 'box') return { ...was, shape: 'area', points: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].map(fr) };
      const K = 0.5523, r5 = (v: number) => Math.round(v * 1e5) / 1e5, round = [[1, 0], [0, 1], [-1, 0], [0, -1]] as Pt[];
      return { ...was, shape: 'area', points: round.map(([x, y]) => fr(at(x, y))), handles: Object.fromEntries(round.map(([x, y], i) => { const [a, b] = spun([-y * r[0] * K, x * r[1] * K], [0, 0], turn), [p, q] = [r5(a / W), r5(b / H)]; return [i, [-p, -q, p, q]]; })) };
    },
    warn(given) {
      const s = now(given), p = lineOf(s).p; if (!p.length) return 'Nothing is left of it.'; return item.view?.crop && p.every(([x, y]) => x < view[0] || y < view[1] || x > view[0] + view[2] || y > view[1] + view[3]) ? 'Outside the crop.' : '';
    },
    say(s) {
      if (s.shape === 'group') return 'Combined'; if (s.shape === 'text') return s.text.replace(/\s+/g, ' ').trim() || 'Text'; if (headsOf(s)) return 'Arrow';
      return s.shape === 'outline' ? (s.closed ? 'Area' : 'Line') : { point: 'Point', box: 'Box', ellipse: 'Oval', area: 'Area', line: 'Line' }[s.shape];
    },
    corner(s, grip) { return bends(s) && Number.isFinite(ofPoint(grip)) && (s.shape === 'area' || (ofPoint(grip) > 0 && ofPoint(grip) < s.points.length - 1)) ? isCorner(s, ofPoint(grip), s.shape === 'area') : null; },
    turn(s, grip, corner) { return bends(s) ? turn(s, ofPoint(grip), s.shape === 'area', corner) : s; },
    addPoint(s, at, u) {
      if (s.shape !== 'outline' && !bends(s)) return null;
      const { p, closed, curved } = lineOf(s), per = curved ? PER : 1; let best = 0;
      if (curved) { p.forEach((q, i) => { if (far(q, at) < far(p[best]!, at)) best = i; }); if (far(p[best]!, at) > 16 * u || best % per === 0) return null; }
      else { let least = Infinity; for (let i = 0; i < (closed ? p.length : p.length - 1); i++) { const a = p[i]!, b = p[(i + 1) % p.length]!, m = far(a, at) + far(b, at) - far(a, b); if (m < least) [least, best] = [m, i]; } if (least > 10 * u) return null; }
      const k = Math.floor(best / per) + 1, put = (q: Pt[]) => [...q.slice(0, k), curved ? (curve(q, closed)[best]!.map(r4) as Pt) : fr(at), ...q.slice(k)], h = (s.hidden ?? []).map((i) => (i >= k ? i + 1 : i));
      return withHidden(s.shape === 'outline' ? everyKey(s, put) : { ...shifted(s, k, 1), points: [...s.points.slice(0, k), fr(curved ? p[best]! : at), ...s.points.slice(k)] }, h);
    },
    dropPoint(s, grip) {
      if ((s.shape !== 'outline' && !bends(s)) || n(s) <= (s.shape === 'area' ? 3 : s.shape === 'outline' && s.closed ? 4 : 2)) return null;
      const k = ofPoint(grip), cut = (q: Pt[]) => q.filter((_, i) => i !== k), h = (s.hidden ?? []).filter((i) => i !== k).map((i) => (i > k ? i - 1 : i));
      return withHidden(s.shape === 'outline' ? everyKey(s, cut) : { ...shifted(s, k, -1), points: cut(s.points) }, h);
    },
    hidePoint(s, grip) {
      if (s.shape !== 'outline' && !bends(s)) return s;
      const k = ofPoint(grip), h = new Set((s as Outline).hidden); if (!h.delete(k)) h.add(k);
      return withHidden(s, [...h]);
    },
  };
}

/** The picture with some shapes painted over it: just as it would be if they were painted out for good, so nothing else is drawn. */
export function redactSurface(item: Pick<ImageItem | ClipItem, 'kind' | 'media' | 'view'>, shapes: PictureShape[], colour: string): Surface<PictureShape> {
  const { width: W, height: H } = item.media;
  return { ...pictureSurface(item, []), marks: () => shapes.map((s) => `<path d="${covers(s, W / H).flat().map((r) => `M${r.map(([x, y]) => `${r2(x * W)} ${r2(y * H)}`).join('L')}Z`).join('')}" fill="${colour}" fill-rule="evenodd" stroke="${colour}" stroke-width="2" stroke-linejoin="round"/>`).join('') };
}
/** The whole picture, with the part to keep picked out by a box to drag. Nothing is cut from the file. */
export function cropSurface(item: Pick<ImageItem, 'kind' | 'media' | 'view'>, box: PictureShape): Surface<PictureShape> {
  const s = pictureSurface({ ...item, view: undefined }, []), [, , W, H] = s.view;
  return { ...s, marks({ u, grip }) {
    const g = s.grips(box), [x0, y0] = g.find((q) => q.id === 'nw')!.at, [x1, y1] = g.find((q) => q.id === 'se')!.at, line = (c: string, w: number) => `<rect x="${r2(x0)}" y="${r2(y0)}" width="${r2(x1 - x0)}" height="${r2(y1 - y0)}" fill="none" stroke="${c}" stroke-width="${r2(w * u)}"/>`;
    return `<path d="M0 0H${W}V${H}H0ZM${r2(x0)} ${r2(y0)}V${r2(y1)}H${r2(x1)}V${r2(y0)}Z" fill="#000" fill-opacity=".6" pointer-events="none"/><g data-id="crop" class="chosen"><rect x="${r2(x0)}" y="${r2(y0)}" width="${r2(x1 - x0)}" height="${r2(y1 - y0)}" fill="transparent"/>${line('rgb(0 0 0/.75)', 5)}${line('#fff', 2.4)}</g>${gripsSvg(g, u, '#1f56b3', grip)}`;
  } };
}
