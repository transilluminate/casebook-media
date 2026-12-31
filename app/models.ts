/**
 * The models that suggest outlines, and the runtime they run in, for the page to load from this machine. They aren't part
 * of this project: each is fetched once, when someone asks for it, from one fixed version, checked, and kept in .cache/models.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

export type Model = 'full' | 'light' | 'xray';
interface Part { file: string; bytes: number; sha256: string }
/** Traces what's in a box. SAM 2.1 (tiny), Meta, Apache 2.0, as converted by the ONNX community. `light` is for machines without a graphics chip to lean on. */
const SAM = 'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/b9034919d2d898944252ac8984061e0efa48ed21/onnx/';
/** Names the bones and some organs on an X-ray. FleXray, Butoi and others, MIT: CC BY-NC 4.0, so not for commercial use. */
const FLEXRAY = 'https://huggingface.co/VictorButoi/flexray/resolve/6b63ddf09cfdff99aea494e3738cf243a4e22cdb/members/flux0375/onnx/';
export const FROM: Record<Model, string> = { full: SAM, light: SAM, xray: FLEXRAY };
export const PARTS: Record<Model, Part[]> = {
  full: [
    { file: 'vision_encoder_fp16.onnx', bytes: 314925, sha256: '7773e79d589dada8e1e630cc7eb18b17b2c5b4faeb1eaab5ebf9df618ecbd50a' },
    { file: 'vision_encoder_fp16.onnx_data', bytes: 67005504, sha256: 'a4dd3759e9b6a476d991fb3493787992e78777e51462695e1bede71ae258103e' },
    { file: 'prompt_encoder_mask_decoder_fp16.onnx', bytes: 229799, sha256: '00ac7200451f246e8307aa1a1648113f47dc45625738406403a0e6b86c69fc55' },
    { file: 'prompt_encoder_mask_decoder_fp16.onnx_data', bytes: 10454016, sha256: '027b457a53f5bd76bb401c59555448451d04b4eab6d2f6a6758406b40133ee2c' },
  ],
  light: [
    { file: 'vision_encoder_quantized.onnx', bytes: 441167, sha256: '8800fdd04b9045cb6060ba8962b83c78ce9bb0976da8f030afa073467a888524' },
    { file: 'vision_encoder_quantized.onnx_data', bytes: 52573088, sha256: 'ea1f677596dc82cef0dc317d78135d892f4b26e20a4439f899aa58d84965b324' },
    { file: 'prompt_encoder_mask_decoder_quantized.onnx', bytes: 290416, sha256: 'a5f31dba5a7f03203dc3a130fdd7766f0fea952eb4aac1f55458549170eb51ff' },
    { file: 'prompt_encoder_mask_decoder_quantized.onnx_data', bytes: 8662016, sha256: 'fdb3179a32388267a944a416c0f992c77a138b69a4bfd94f0bbf7089430d7489' },
  ],
  xray: [{ file: 'flexray-flux0375-256-fp16.onnx', bytes: 203297320, sha256: 'b8eb8851121cc694f9b529f2cd46f4f1bda29fcbb0eada7b1512af0d57462f15' }],
};
export interface State { ready: boolean; getting: boolean; got: number; total: number; error: string }
const runs = new Map<string, { got: number; error: string; done: boolean }>();
const there = (dir: string, p: Part) => { try { return fs.statSync(path.join(dir, p.file)).size === p.bytes; } catch { return false; } };

export function state(dir: string, size: Model): State {
  const run = runs.get(dir + size), parts = PARTS[size], ready = parts.every((p) => there(dir, p));
  return { ready, getting: !!run && !run.done, got: ready ? 0 : (run?.got ?? 0), total: parts.reduce((t, p) => t + p.bytes, 0), error: ready ? '' : (run?.error ?? '') };
}
/** Fetches what's missing. Nothing takes its real name until it's been checked, so half a file can't be mistaken for one. */
export async function get(dir: string, size: Model, from = FROM[size], parts = PARTS[size]) {
  const key = dir + size; if (runs.get(key)?.done === false) return;
  const run = { got: 0, error: '', done: false }; runs.set(key, run);
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const p of parts) {
      if (there(dir, p)) { run.got += p.bytes; continue; }
      const r = await fetch(from + p.file).catch(() => { throw new Error('there’s no connection to where it’s kept'); }); if (!r.ok || !r.body) throw new Error(`where it’s kept answered ${r.status}`);
      const part = path.join(dir, `${p.file}.part`), out = fs.createWriteStream(part), hash = createHash('sha256'); let n = 0;
      try { for await (const chunk of r.body) { n += chunk.length; if (n > p.bytes) throw new Error('it isn’t the file it should be'); hash.update(chunk); run.got += chunk.length; if (!out.write(chunk)) await new Promise((ok) => out.once('drain', ok)); } }
      finally { await new Promise<void>((ok) => out.end(ok)); }
      if (n !== p.bytes || hash.digest('hex') !== p.sha256) { fs.rmSync(part); throw new Error('it isn’t the file it should be'); }
      fs.renameSync(part, path.join(dir, p.file));
    }
  } catch (e) { run.error = (e as Error).message; } finally { run.done = true; }
}

const RUNTIME = path.join(import.meta.dirname, '../node_modules/onnxruntime-web/dist');
export async function answerTrace(dir: string, req: IncomingMessage, res: ServerResponse) {
  const say = (code: number, what: object) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(what)); };
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? '')) return say(403, { error: 'not from there' });
  const [, what = ''] = /^\/__trace\/([\w.-]+)$/.exec(new URL(req.url!, 'http://localhost').pathname) ?? [], size = what in PARTS ? (what as Model) : null;
  if (size && req.method === 'GET') return say(200, state(dir, size));
  if (size && req.method === 'POST') {
    if (req.headers.origin !== `http://${req.headers.host}` || req.headers['x-casebook-media'] !== '1') return say(403, { error: 'not from there' });
    void get(dir, size); return say(200, state(dir, size));
  }
  const file = /^ort[\w.-]*\.(mjs|wasm)$/.test(what) ? path.join(RUNTIME, what) : Object.values(PARTS).flat().some((p) => p.file === what && there(dir, p)) ? path.join(dir, what) : null;
  if (!file || req.method !== 'GET' || !fs.existsSync(file)) return say(404, { error: 'there is no such file' });
  res.writeHead(200, { 'content-type': what.endsWith('.mjs') ? 'text/javascript' : what.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'content-length': fs.statSync(file).size, 'cache-control': 'no-cache', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' });
  fs.createReadStream(file).pipe(res);
}
