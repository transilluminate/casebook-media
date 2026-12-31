/** A clip in the browser: its frames, ways of looking at them, and following an outline through them. */
import { GifReader } from 'omggif';
import { decode } from '../draw/gif.js';
import type { Moving } from '../draw/picture.ts';
import { isKeyed, placedAt, placesOf, stopped, type Keyed, type Where } from '../draw/place.ts';
import { SLIGHT, loopsOf, sketch, type Loops } from '../draw/loop.ts';
import { controls, pyramid, track, type Level } from '../draw/track.js';
import type { ClipItem, Combined, PictureShape, Tracks } from '../format/schema.ts';
import { shapesIn } from '../format/tree.ts';
import { paintedClip } from './redact.ts';

type Outline = Extract<PictureShape, { shape: 'outline' }>;
type Mover = Outline | Keyed;
const moves = (s: { shape: string }): s is Mover => s.shape === 'outline' || isKeyed(s);
/** What its place on each frame depends on, and nothing else: a new name or colour doesn't mean following it again. */
const keyOf = (s: Mover) => JSON.stringify(s.shape === 'outline' ? [s.closed, s.moves, s.keys, s.hidden] : [s.shape, s.moves, s.keys, s.shape === 'text' && s.size]);
type Run = [number, number][][] | Where[];
/** Frames, first to last. */
export type Span = [number, number];
const NONE = new Float32Array(0);
export type View = 'clip' | 'near' | 'all' | 'moves';
/** Each brings out what one frame hides. */
export const VIEWS: [View, string][] = [['clip', 'The clip'], ['near', 'Smoothed (5 frames)'], ['all', 'All frames, averaged'], ['moves', 'What moves']];

export class Clip implements Moving {
  w: number; h: number; frames: Uint8ClampedArray[]; fps: number; delays: number[]; private covers: [number, number, number, number][]; private seen = new Map<string, HTMLCanvasElement>(); private pyr: Level[][] | null = null;
  private known = new Map<string, Run>(); /** The same, however it was trimmed: near enough while it's being followed again. */ private near = new Map<string, Run>(); /** And the last there was for each shape, by id. */ private latest = new Map<string, Run>();
  /** The frames that play, if not all. An outline that's followed round a loop meets itself. */ trim: Span | null; private crop: readonly number[]; private round: Loops | null = null;
  constructor(item: ClipItem, bytes: Uint8Array, tracks: Tracks | null, /** The same clip as it was, to take where everything goes from. */ was?: Clip) {
    const g = decode(GifReader, bytes); this.delays = g.delays; if (was) [this.known, this.near, this.latest] = [was.known, was.near, was.latest]; [this.w, this.h, this.frames, this.fps] = [g.w, g.h, g.frames, item.media.fps];
    this.trim = item.view?.trim ?? null; this.crop = item.view?.crop ?? [0, 0, 1, 1];
    this.covers = (item.view?.covers ?? []).map(([x, y, w, h]) => [x * g.w, y * g.h, w * g.w, h * g.h].map(Math.round) as [number, number, number, number]);
    for (const s of shapesIn(item.marks)) { const p = tracks?.paths[s.id] ?? tracks?.places?.[s.id]; if (p && moves(s)) this.keep(s, p); }
  }
  /** A frame, or another way of looking at the clip, with giveaway words covered. */
  picture(view: View, f: number): HTMLCanvasElement {
    const key = view === 'clip' || view === 'near' ? `${view}${f}` : view, had = this.seen.get(key); if (had) return had;
    const { w, h, frames } = this, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!, im = new ImageData(w, h);
    if (view === 'clip') im.data.set(frames[f]!);
    else {
      const from = view === 'near' ? Math.max(0, f - 2) : 0, to = view === 'near' ? Math.min(frames.length, f + 3) : frames.length, n = to - from, s = new Float32Array(w * h), q = new Float32Array(w * h);
      for (let k = from; k < to; k++) { const d = frames[k]!; for (let i = 0; i < w * h; i++) { const a = (d[i * 4]! + d[i * 4 + 1]! + d[i * 4 + 2]!) / 3; s[i]! += a; q[i]! += a * a; } }
      for (let i = 0; i < w * h; i++) {
        const m = s[i]! / n, sd = Math.sqrt(Math.max(0, q[i]! / n - m * m)), o = i * 4;
        if (view === 'moves') { im.data[o] = sd * 7 + m * 0.25; im.data[o + 1] = sd * 4 + m * 0.25; im.data[o + 2] = m * 0.3; } else im.data[o] = im.data[o + 1] = im.data[o + 2] = m;
        im.data[o + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0); g.fillStyle = '#000'; this.covers.forEach((r) => g.fillRect(...r));
    this.seen.set(key, c); return c;
  }
  private keep(s: Mover, p: Run) { this.known.set(this.trim + keyOf(s), p); this.near.set(keyOf(s), p); this.latest.set(s.id, p); }
  private run = (s: Mover) => this.known.get(this.trim + keyOf(s)) ?? this.near.get(keyOf(s));
  paths = (s: Outline) => this.run(s) as [number, number][][] | undefined;
  places = (s: Keyed) => this.run(s) as Where[] | undefined;
  last = (id: string) => this.latest.get(id);
  /** A shape as it is on one frame, there to be drawn on another. */
  placed(s: PictureShape, f: number, on: number): PictureShape | null { if (isKeyed(s)) { const w = s.keys[f] ?? this.places(s)?.[f]; return w ? stopped(placedAt(s, w)) : null; } if (s.shape !== 'outline') return null; const p = s.keys[f] ?? this.paths(s)?.[f]; return p ? { ...s, keys: { [on]: s.keys[f] ?? controls(p as [number, number][], s.closed).map(([x, y]): [number, number] => [x / this.w, y / this.h]) } } : null; }
  /** Something with an inside, as it is on one frame, for painting over. */
  solid(s: PictureShape | Combined, f: number): PictureShape | Combined {
    if (isKeyed(s)) return this.placed(s, f, f) ?? stopped(s); if (s.shape !== 'outline') return s;
    if (!this.known.has(this.trim + keyOf(s))) this.follow(s); return { id: s.id, shape: 'area', points: this.paths(s)![f]!.map(([x, y]): [number, number] => [x / this.w, y / this.h]) };
  }
  /** The whole of it with some shapes painted over, every frame, whether or not it's one that plays. */
  painted(shapes: (PictureShape | Combined)[], colour: string) { shapes.forEach((s) => { if (moves(s) && !this.known.has(this.trim + keyOf(s))) this.follow(s); }); return paintedClip(this, (f) => shapes.map((s) => this.solid(s, f)), colour); }
  /** How well it goes round, and the best ways it could. */
  get loops(): Loops { return (this.round ??= loopsOf(this.frames.map((d) => sketch(d, this.w, this.h, this.crop)))); }
  /** The two frames that should look alike if it goes round well: the first, and the one that would have come after the last. */
  ends = ([a, b]: Span): Span => (b + 1 < this.frames.length ? [a, b + 1] : a ? [a - 1, b] : [a, b]);
  /** What moves and isn't yet followed through the clip. One that only goes where it's put takes no time, so it's done here and now. */
  unknown = (shapes: PictureShape[]) => shapes.filter((s): s is Mover => { if (!moves(s) || this.known.has(this.trim + keyOf(s))) return false; if (s.moves === 'still') this.follow(s); return s.moves !== 'still'; });
  /** How long following something has been taking. Nobody knows till it's been done once. */ private slow = 400;
  /** Whether following these will take long enough to say so. */ lengthy = (s: Mover[]) => s.length * this.slow > 200;
  follow(s: Mover) { const from = performance.now(); this.carry(s); if (s.moves !== 'still') this.slow = performance.now() - from; }
  private carry(s: Mover) { const { w, h } = this, look = s.moves === 'still' ? this.frames.map(() => [{ w, h, g: NONE }]) : (this.pyr ??= this.frames.map((d) => pyramid(d, w, h))), t = this.trim, loop = t && { first: t[0], last: t[1], round: this.loops.jump(...t) <= SLIGHT }; this.keep(s, s.shape === 'outline' ? track(look, s, loop) : placesOf(look, s, loop, w, h)); }
  /** For tracks.json: everything that moves, an outline to a tenth of a pixel. */
  export(item: ClipItem): Omit<Tracks, 'for'> {
    const paths: Tracks['paths'] = {}, places: NonNullable<Tracks['places']> = {}, was = this.trim; this.trim = item.view?.trim ?? null;
    for (const s of shapesIn(item.marks)) {
      if (!moves(s)) continue; if (!this.known.has(this.trim + keyOf(s))) this.follow(s);
      if (s.shape === 'outline') paths[s.id] = this.paths(s)!.map((p) => p.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])); else places[s.id] = this.places(s)! as never;
    }
    this.trim = was; return { paths, ...(Object.keys(places).length && { places }) };
  }
}
