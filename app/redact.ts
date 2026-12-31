/** Painting something out of a picture for good, such as a name burnt into it. */
import { GifWriter } from 'omggif';
import { encode } from '../draw/gif.js';
import type { Combined, PictureShape } from '../format/schema.ts';
import { covered, covers } from '../draw/combine.ts';
import type { Pt } from '../draw/surface.ts';

type Shapes = (PictureShape | Combined)[];
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** The colour at a spot, given in fractions: the average of the nine pixels there, since one alone may be a speck. */
export function colourAt({ width: w, height: h, data }: ImageData, [x, y]: Pt): string {
  const [cx, cy] = [Math.max(1, Math.min(w - 2, Math.floor(x * w))), Math.max(1, Math.min(h - 2, Math.floor(y * h)))], sum = [0, 0, 0];
  for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) sum.forEach((_, k) => { sum[k]! += data[(j * w + i) * 4 + k]! / 9; });
  return hex(sum);
}
/** What's round some shapes: the middle of the colours just outside their edges, so a stray letter there doesn't sway it. */
export function colourRound(of: ImageData, shapes: Shapes): string {
  const { width: w, height: h, data } = of, all = shapes.flatMap((s) => covers(s, w / h)), seen: number[][] = [[], [], []];
  for (const [ring] of all) ring!.forEach(([x, y], i) => {
    const [a, b] = ring![(i + 1) % ring!.length]!, dx = (a - x) * w, dy = (b - y) * h, long = Math.hypot(dx, dy); if (!long) return;
    for (let t = 0; t < long; t += 2) for (const out of [-4, -2.5, 2.5, 4]) {
      const px = x * w + (dx * t - dy * out) / long, py = y * h + (dy * t + dx * out) / long, k = (Math.floor(py) * w + Math.floor(px)) * 4; if (px < 0 || py < 0 || px >= w || py >= h || covered([px / w, py / h], all)) continue; seen.forEach((s, c) => s.push(data[k + c]!));
    }
  });
  return seen[0]!.length ? hex(seen.map((s) => s.sort((a, b) => a - b)[s.length >> 1]!)) : '#000000';
}
/** The whole picture, drawn afresh with shapes of plain colour on it. Nothing else in the file comes along: no camera, place or patient details. */
export async function painted(url: string, shapes: Shapes, colour: string): Promise<HTMLCanvasElement> {
  const b = await createImageBitmap(await (await fetch(url)).blob()), c = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(b, 0, 0); b.close(); paint(g, shapes, colour); return c;
}
/** The line round it is for the pixels an edge runs through: filled alone, they'd keep a little of what was there. */
function paint(g: CanvasRenderingContext2D, shapes: Shapes, colour: string) {
  const c = g.canvas; g.fillStyle = g.strokeStyle = colour; g.lineWidth = 2; g.lineJoin = 'round';
  for (const s of shapes) { g.beginPath(); for (const ring of covers(s, c.width / c.height).flat()) { ring.forEach(([x, y], i) => (i ? g.lineTo(x * c.width, y * c.height) : g.moveTo(x * c.width, y * c.height))); g.closePath(); } g.fill('evenodd'); g.stroke(); }
}
/** A whole clip, every frame of it, with the shapes wherever they are on each. Everywhere else it's as it was, to the pixel. */
export function paintedClip(of: { w: number; h: number; frames: Uint8ClampedArray[]; delays: number[] }, on: (frame: number) => Shapes, colour: string): Uint8Array {
  const { w, h } = of, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true })!, rgb = [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16)); let was = '', mask: number[] = [];
  const frames = of.frames.map((d, f) => {
    const shapes = on(f), key = JSON.stringify(shapes); if (key !== was) { was = key; g.clearRect(0, 0, w, h); paint(g, shapes, '#fff'); const m = g.getImageData(0, 0, w, h).data; mask = []; for (let i = 0; i < w * h; i++) if (m[i * 4 + 3]) mask.push(i * 4); }
    const out = d.slice(); for (const k of mask) { out[k] = rgb[0]!; out[k + 1] = rgb[1]!; out[k + 2] = rgb[2]!; } return out;
  });
  return encode(GifWriter as never, { ...of, frames });
}
