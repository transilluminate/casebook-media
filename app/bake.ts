/** An item as Casebook shows it, made here since it takes a browser to draw one: cropped, covered and no bigger than it needs to be, with its marks drawn. */
import type { ClipItem, ImageItem, Item, PictureShape } from '../format/schema.ts';
import { shapesIn } from '../format/tree.ts';
import { draw } from '../to/learners.ts';
import type { Sent } from '../to/put.ts';
import type { Clip } from './clip.ts';
import { pictureUrl } from './data.ts';

/** What Casebook takes: bigger than this, and a learner's phone pays for it. */
const MOST = 800 * 1024, MOST_CLIP = 1600 * 1024;
/** The longest side worth sending, and for a clip each frame's, and how many pixels all its frames have between them. */
const SIDE = 1400, FRAME = 720, SHEET = 12e6;

const canvas = (width: number, height: number) => { const c = Object.assign(document.createElement('canvas'), { width, height }), g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; return { c, g }; };
const packed = (c: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('this browser couldn’t make the picture'))), type, quality));
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const;
async function send(b: Blob): Promise<NonNullable<Sent['picture']>> { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return { type: TYPES[b.type as keyof typeof TYPES], data: btoa(s) }; }
/** As good as fits. A browser that can't make one kind makes a PNG instead, so then it's a JPEG. */
async function fitted(c: HTMLCanvasElement, type: string, most: number): Promise<Blob | null> {
  for (const q of [0.9, 0.8, 0.7, 0.6, 0.5]) { const b = await packed(c, type, q); if (b.type !== type) return fitted(c, 'image/jpeg', most); if (b.size <= most) return b; } return null;
}

async function still(item: ImageItem, [x, y, w, h]: number[]): Promise<Sent['picture']> {
  const file = await (await fetch(pictureUrl(item))).blob(), { crop, covers } = item.view ?? {}; if (!crop && !covers?.length && file.size <= MOST) return undefined;
  const from = await createImageBitmap(file); for (let side = SIDE; ; side *= 0.8) {
    const k = Math.min(1, side / Math.max(w!, h!)), { c, g } = canvas(Math.round(w! * k), Math.round(h! * k)); g.setTransform(c.width / w!, 0, 0, c.height / h!, 0, 0); g.drawImage(from, -x!, -y!);
    g.fillStyle = '#000'; for (const [a, b, cw, ch] of covers ?? []) g.fillRect(a * item.media.width - x!, b * item.media.height - y!, cw * item.media.width, ch * item.media.height);
    const whole = item.media.file.endsWith('.png') ? await packed(c, 'image/png') : null, b = whole && whole.size <= MOST ? whole : await fitted(c, 'image/jpeg', MOST); if (b) { from.close(); return send(b); }
  }
}
/** The frames that play, on one sheet, left to right then down. */
async function sheet(item: ClipItem, clip: Clip, [x, y, w, h]: number[]): Promise<{ picture: Sent['picture']; of: { frames: number; cols: number; fps: number } }> {
  const [from, to] = item.view?.trim ?? [0, item.media.frames - 1], n = to - from + 1;
  for (let side = FRAME; ; side *= 0.85) {
    const k = Math.min(1, side / Math.max(w!, h!), Math.sqrt(SHEET / (n * w! * h!))), fw = Math.round(w! * k), fh = Math.round(h! * k), cols = Math.min(n, Math.max(1, Math.round(Math.sqrt((n * fh) / fw)))), { c, g } = canvas(fw * cols, fh * Math.ceil(n / cols));
    for (let i = 0; i < n; i++) g.drawImage(clip.picture('clip', from + i), x!, y!, w!, h!, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
    const b = await fitted(c, 'image/webp', MOST_CLIP); if (b) return { picture: await send(b), of: { frames: n, cols, fps: item.media.fps } };
  }
}

export async function bake(item: Item, clip: Clip | null): Promise<Sent> {
  if (item.kind === 'signal') return {};
  if (item.kind === 'image') { const { drawing } = draw(item), picture = await still(item, drawing.view); return { drawing, ...(picture && { picture }) }; }
  if (!clip) throw new Error('the clip hasn’t opened yet'); for (const s of clip.unknown(shapesIn(item.marks) as PictureShape[])) clip.follow(s);
  const { drawing } = draw(item, clip), { picture, of } = await sheet(item, clip, drawing.view); return { drawing: { ...drawing, clip: of }, picture: picture! };
}
