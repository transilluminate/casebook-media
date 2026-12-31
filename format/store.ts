/** Items on disk: reads, checks and writes items/<id>/. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { itemSchema, problemsIn, type ClipItem, type Item, type Signal, type Tracks } from './schema.ts';
import { shapesIn } from './tree.ts';
import { upgrade } from './upgrade.ts';

export const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
/** A fingerprint of a clip's outlines, so tracks.json can be known to be out of date. */
export const outlinesOf = (item: ClipItem) =>
  sha256(JSON.stringify([item.media.sha256, ...(item.view?.trim ? [item.view.trim] : []), shapesIn(item.marks).flatMap((s): unknown[] => (s.shape === 'outline' ? [[s.id, s.closed, s.moves, s.keys, s.hidden]] : 'keys' in s && s.keys ? [[s.id, s.shape, s.moves, s.keys]] : []))]));

/** JSON with each point, and each short list of numbers, on one line: a moved point is a one-line diff. */
export const pretty = (x: unknown) => JSON.stringify(x, null, 2).replace(/\[\s+(-?[\d.e-]+(?:,\s+-?[\d.e-]+)*)\s+\]/g, (_, n: string) => `[${n.replace(/\s+/g, ' ')}]`) + '\n';

/** An item as it should be, or a list of what's wrong with it. */
export function readItem(dir: string): { item: Item | null; problems: string[] } {
  const at = path.join(dir, 'item.json');
  if (!fs.existsSync(at)) return { item: null, problems: ['there is no item.json'] };
  let json: unknown;
  try { json = JSON.parse(fs.readFileSync(at, 'utf8')); } catch (e) { return { item: null, problems: [`item.json: ${(e as Error).message}`] }; }
  const r = itemSchema.safeParse(upgrade(json).json);
  if (!r.success) return { item: null, problems: problemsIn(r.error) };
  const item = r.data, problems: string[] = [];
  if (item.id !== path.basename(dir)) problems.push(`is called ${item.id}, but its folder is ${path.basename(dir)}`);
  const file = path.join(dir, item.media.file);
  if (!fs.existsSync(file)) return { item, problems: [...problems, `${item.media.file} is missing`] };
  const bytes = fs.readFileSync(file);
  if (sha256(bytes) !== item.media.sha256) problems.push(`${item.media.file} has changed since it was marked: check the marks still fit`);
  if (item.kind === 'signal') {
    const s = JSON.parse(bytes.toString()) as Signal;
    if (s.rate !== item.media.rate) problems.push(`media.rate is ${item.media.rate}, but the samples are at ${s.rate}`);
    for (const l of item.media.leads) {
      const n = s.leads[l]?.length ?? 0;
      if (Math.abs(n / s.rate - item.media.seconds) > 0.05) problems.push(`lead ${l} lasts ${(n / s.rate).toFixed(2)} s, not ${item.media.seconds}`);
    }
  }
  if (item.kind === 'clip' && item.derived) {
    for (const f of [...(item.derived.sheet ? [item.derived.sheet.file] : []), item.derived.tracks]) if (!fs.existsSync(path.join(dir, f))) problems.push(`${f} is missing: rebuild it`);
    const t = path.join(dir, item.derived.tracks);
    if (fs.existsSync(t) && (JSON.parse(fs.readFileSync(t, 'utf8')) as Tracks).for !== outlinesOf(item)) problems.push(`${item.derived.tracks} is from older outlines: rebuild it`);
  }
  return { item, problems };
}

/** Adds an item, never over one that's there. */
export function addItem(root: string, item: Item, files: Record<string, Uint8Array | string>) {
  const r = itemSchema.safeParse(item);
  if (!r.success) throw new Error(problemsIn(r.error).join('\n'));
  const dir = path.join(root, 'items', item.id);
  if (fs.existsSync(dir)) throw new Error(`There is already an item called ${item.id}.`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), b);
  fs.writeFileSync(path.join(dir, 'item.json'), pretty(r.data));
  return dir;
}
/** Rewrites an item kept in an older form in today's, its tracks too. True if it needed it. */
export function convert(dir: string): boolean {
  const at = path.join(dir, 'item.json'), old = JSON.parse(fs.readFileSync(at, 'utf8')), { json, were } = upgrade(old); if (json === old) return false;
  const item = itemSchema.parse(json), t = item.kind === 'clip' && item.derived ? path.join(dir, item.derived.tracks) : '';
  if (item.kind === 'clip' && t && Object.keys(were).length && fs.existsSync(t)) { const { paths, places } = JSON.parse(fs.readFileSync(t, 'utf8')) as Tracks, now = <T>(of: Record<string, T>) => Object.fromEntries(Object.entries(of).map(([k, p]) => [were[k] ?? k, p])); fs.writeFileSync(t, JSON.stringify({ for: outlinesOf(item), paths: now(paths), ...(places && { places: now(places) }) } satisfies Tracks)); }
  fs.writeFileSync(at, pretty(item)); return true;
}
export const itemDirs = (root: string) => { const d = path.join(root, 'items'); return fs.existsSync(d) ? fs.readdirSync(d).filter((n) => fs.statSync(path.join(d, n)).isDirectory()).sort().map((n) => path.join(d, n)) : []; };
