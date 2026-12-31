/**
 * Runs the models away from the page, so nothing stutters. Nothing leaves this machine. For tracing, taking in a picture
 * is the slow part and is done once; after that each box takes a moment.
 */
import type * as Ort from 'onnxruntime-web';
import { CUTS, MANY, PARTS, SHAFTS, UNSURE, type Found } from '../draw/anatomy.ts';
import { squareOf } from '../draw/film.ts';
import { outlinesOf, piecesOf } from '../draw/mask.ts';
import type { Hands } from '../draw/fit.ts';
import type { Edge } from '../draw/mask.ts';
import type { Pt } from '../draw/surface.ts';
import type { Model } from './models.ts';

type Size = Exclude<Model, 'xray'>;

export type Ask = { kind: 'size' } | { kind: 'load'; size: Size } | { kind: 'see'; key: string; picture: ImageBitmap } | { kind: 'trace'; key: string; box: [number, number, number, number]; aspect: number; /** Points alone, for a clip. */ plain: boolean } | { kind: 'loadXray'; cpu: boolean } | { kind: 'name'; picture: ImageBitmap };
export type Reply = { size: Size } | { edges: Edge[] } | { found: Found[] } | Record<string, never>;
const SIDE = 1024, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225], NAME = { full: 'fp16', light: 'quantized' };
let ort: typeof Ort, look: Ort.InferenceSession, draw: Ort.InferenceSession, name: Ort.InferenceSession;
const AT = `${location.origin}/__trace/`;
async function wake() { if (ort) return; ort = await import(/* @vite-ignore */ `${AT}ort.webgpu.min.mjs`); ort.env.wasm.wasmPaths = AT; ort.env.logLevel = 'error'; }
const seen = new Map<string, Record<string, Ort.Tensor>>();

const work = {
  /** The bigger model needs a graphics chip that handles half-size numbers. Without one, the lighter is quicker. */
  async size() { const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu, a = await gpu?.requestAdapter().catch(() => null); return { size: a?.features.has('shader-f16') ? 'full' : 'light' } as const; },
  async load({ size }: { size: Size }) {
    await wake();
    const open = (name: string, on: string) => { const file = `${name}_${NAME[size]}.onnx`; return ort.InferenceSession.create(AT + file, { executionProviders: [on], logSeverityLevel: 3, externalData: [{ path: `${file}_data`, data: `${AT}${file}_data` }] }); };
    seen.clear(); look = await open('vision_encoder', size === 'full' ? 'webgpu' : 'wasm');
    // Small enough that moving it to the graphics chip and back would cost more than it saved.
    draw = await open('prompt_encoder_mask_decoder', 'wasm'); return {};
  },
  async see({ key, picture }: { key: string; picture: ImageBitmap }) {
    if (seen.has(key)) return {};
    const g = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(picture, 0, 0, SIDE, SIDE); picture.close();
    const d = g.getImageData(0, 0, SIDE, SIDE).data, n = SIDE * SIDE, x = new Float32Array(3 * n);
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = (d[i * 4 + c]! / 255 - MEAN[c]!) / SPREAD[c]!;
    const out = await look.run({ pixel_values: new ort.Tensor('float32', x, [1, 3, SIDE, SIDE]) }), kept: Record<string, Ort.Tensor> = {};
    for (const [k, t] of Object.entries(out)) kept[k] = new ort.Tensor('float32', (await t.getData()) as Float32Array, t.dims);
    // Each is about 13 MB: keep the last few.
    seen.set(key, kept); while (seen.size > 6) seen.delete(seen.keys().next().value!); return {};
  },
  async loadXray({ cpu }: { cpu: boolean }) {
    await wake(); const open = (on: string) => ort.InferenceSession.create(`${AT}flexray-flux0375-256-fp16.onnx`, { executionProviders: [on], logSeverityLevel: 3 });
    name = !cpu && (await work.size()).size === 'full' ? await open('webgpu').catch(() => open('wasm')) : await open('wasm'); return {};
  },
  /** Made ready the way the model was taught: on black, square, in grey, its darkest and brightest 0.5% left out of the stretch. */
  async name({ picture }: { picture: ImageBitmap }) {
    const n = 256, { width: w, height: h } = picture, s = Math.max(w, h), g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; g.fillRect(0, 0, w, h); g.drawImage(picture, 0, 0); picture.close();
    const x = squareOf(g.getImageData(0, 0, w, h).data, w, h, n), o = x.toSorted(), lo = o[Math.round(0.005 * (n * n - 1))]!, hi = o[Math.round(0.995 * (n * n - 1))]!;
    const r = await name.run({ input: new ort.Tensor('float32', x.map((v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo + 1e-6)))), [1, 1, n, n]) }), all = (await r['probabilities']!.getData()) as Float32Array, found: Found[] = [];
    const [px, py] = [(s - w) / 2 / s, (s - h) / 2 / s], on = [px, py, 1 - px, 1 - py] as const, bent = (b: Hands[]) => b.map(([p, q, u, v]): Hands => [(p * s) / w, (q * s) / h, (u * s) / w, (v * s) / h]);
    const place = (q: Pt[]) => q.map(([a, b]): Pt => [Math.max(0, Math.min(1, (a * s - (s - w) / 2) / w)), Math.max(0, Math.min(1, (b * s - (s - h) / 2) / h))]);
    PARTS.forEach((id, k) => {
      if (!k) return; const p = all.slice(k * n * n, (k + 1) * n * n); let size = 0, sum = 0; for (const v of p) if (v > 0.5) { size++; sum += v; }
      const pieces = size < 16 ? [] : piecesOf(p.map((v) => v - 0.5), n, MANY.has(id) && sum / size >= UNSURE ? CUTS : [], SHAFTS.has(id), on).map((q) => ({ points: place(q.points), ...(q.handles && { handles: bent(q.handles) }), holes: q.holes.map(place), ...(q.bends && { bends: q.bends.map(bent) }) }));
      if (pieces.length) found.push({ id, size: size / (n * n), sure: sum / size, pieces, map: Uint8Array.from(p, (v) => v * 255) });
    });
    return { found };
  },
  async trace({ key, box, aspect, plain }: { key: string; box: [number, number, number, number]; aspect: number; plain: boolean }) {
    const none = { input_points: new ort.Tensor('float32', new Float32Array(0), [1, 1, 0, 2]), input_labels: new ort.Tensor('int64', new BigInt64Array(0), [1, 1, 0]) };
    const r = await draw.run({ ...none, input_boxes: new ort.Tensor('float32', Float32Array.from(box, (v) => v * SIDE), [1, 1, 4]), ...seen.get(key)! }), m = r['pred_masks']!, n = m.dims.at(-1)!, all = m.data as Float32Array, sure = [...(r['iou_scores']!.data as Float32Array)];
    return { edges: outlinesOf(sure.map((_, i) => all.slice(i * n * n, (i + 1) * n * n)), sure, n, box, aspect, plain) };
  },
};
// One thing at a time: the runtime can't do two at once.
let line: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data: { id, ask } }: MessageEvent<{ id: number; ask: Ask }>) => {
  line = line.then(() => (work[ask.kind] as (a: Ask) => Promise<Reply>)(ask)).then((reply) => postMessage({ id, reply }), (e) => postMessage({ id, error: String((e as Error)?.message ?? e) }));
};
