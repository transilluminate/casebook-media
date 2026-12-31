/**
 * The library's server, as a part of Vite's: this machine only. Reads items/, and keeps changes to an item's marks and
 * words. What it's of, where it came from and its licence can't be changed from the page.
 */
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { GifReader } from 'omggif';
import type { Plugin } from 'vite';
import { itemSchema, problemsIn, type ClipItem, type Item, type Tracks } from '../format/schema.ts';
import type { Detected } from '../draw/anatomy.ts';
import { Pages, answerMcp } from './mcp.ts';
import { answerTrace } from './models.ts';
import { addItem, itemDirs, outlinesOf, pretty, readItem, sha256 } from '../format/store.ts';
import { Atlas } from '../from/atlas.ts';
import { PtbXl, MEASURES, type Asked, type Measure } from '../from/ptbxl.ts';
import { casebookAt, inCasebook } from '../to/casebook.ts';
import { putIn, type Sent } from '../to/put.ts';
import { whyNot } from '../to/learners.ts';
import { broughtItem, kebab, missing, pictureSize, type Brought } from '../from/sources.ts';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', json: 'application/json' };
class Refused extends Error { code: number; constructor(code: number, message: string) { super(message); this.code = code; } }
const body = (req: IncomingMessage) => new Promise<string>((ok, no) => { const parts: Buffer[] = []; let n = 0; req.on('data', (d: Buffer) => { n += d.length; if (n > 40e6) { no(new Refused(413, 'that is too big')); req.destroy(); } else parts.push(d); }); req.on('end', () => ok(Buffer.concat(parts).toString())); req.on('error', no); });

const fromThisPage = (req: IncomingMessage) => { if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? '')) throw new Refused(403, 'not from there'); };
const ours = (req: IncomingMessage) => { if (req.headers.origin !== `http://${req.headers.host}` || req.headers['x-casebook-media'] !== '1') throw new Refused(403, 'not from there'); };
/** What the X-ray model has found, beside the item. */
const DETECTED = 'detected.json';
/** Of how a clip is shown, only which frames play can be changed. */
const trimmed = (was: ClipItem['view'], trim: [number, number] | undefined): ClipItem['view'] => { const { trim: _, ...rest } = was ?? {}, view = { ...rest, ...(trim && { trim }) }; return Object.keys(view).length ? view : undefined; };
/** Written beside it, then swapped in, so a crash can't leave half a file. */
const swapIn = (at: string, what: string | Uint8Array) => { fs.writeFileSync(`${at}.part`, what); fs.renameSync(`${at}.part`, at); };
/** A clip with something in it painted over. Whatever else has the old frames goes too: the sheet of them, and the copy kept from looking for it. */
function repainted(dir: string, was: ClipItem, bytes: Buffer, atlas: Atlas): Item {
  let now: GifReader | null = null; try { now = new GifReader(bytes); } catch { /* Not a clip at all. */ } if (!now || now.width !== was.media.width || now.height !== was.media.height || now.numFrames() !== was.media.frames) throw new Refused(400, 'that isn’t the same clip');
  const { sheet, ...derived } = was.derived ?? {}, item = { ...was, checked: null, media: { ...was.media, sha256: sha256(bytes) }, ...(was.derived && { derived: derived as { tracks: string } }) }, t = was.derived && path.join(dir, was.derived.tracks), had = t && fs.existsSync(t) ? JSON.parse(fs.readFileSync(t, 'utf8')) as Tracks : null;
  swapIn(path.join(dir, was.media.file), bytes); swapIn(path.join(dir, 'item.json'), pretty(item)); if (sheet) fs.rmSync(path.join(dir, sheet.file), { force: true });
  // Where things were followed to still holds.
  if (t && had?.for === outlinesOf(was)) fs.writeFileSync(t, JSON.stringify({ ...had, for: outlinesOf(item) })); if (was.source.site === 'pocus-atlas' && was.source.ref) atlas.forget(was.source.ref); return item;
}
/** A name of its own, from its title. */
const nameFor = (root: string, title: string, or: string) => { const base = kebab(title) || or; let name = base; for (let n = 2; ['list', 'new', 'casebook', 'add', 'ecg', 'clip'].includes(name) || fs.existsSync(path.join(root, 'items', name)); n++) name = `${base}-${n}`; return name; };
const today = () => new Date().toLocaleDateString('sv');

/** Finding an ECG: what there is, what matches, one to look at, and one to keep. */
export async function answerEcg(root: string, ptb: PtbXl, req: IncomingMessage, res: ServerResponse) {
  const send = (code: number, what: object) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(what)); };
  try {
    fromThisPage(req); const u = new URL(req.url!, 'http://localhost'), q = u.searchParams, [, what, id] = /^\/__ecg\/([a-z]+)(?:\/(\d+))?$/.exec(u.pathname) ?? [];
    const here = () => new Map(itemDirs(root).map((d) => readItem(d).item).filter((i) => i?.source.site === 'ptb-xl' && i.source.ref).map((i) => [i!.source.ref!, i!.id]));
    if (req.method === 'POST' && what === 'add' && id) {
      ours(req); const had = here().get(id); if (had) return send(200, readItem(path.join(root, 'items', had)).item!);
      const { item, text } = await ptb.item(Number(id), today()), whole = { ...item, id: nameFor(root, item.title, 'ecg') } as Item; addItem(root, whole, { 'signal.json': text }); return send(200, whole);
    }
    if (req.method !== 'GET') throw new Refused(405, 'can’t do that');
    if (what === 'statements') return send(200, (await ptb.all()).statements);
    if (what === 'record' && id) return send(200, await ptb.signal(Number(id)));
    if (what === 'search') {
      const ranges: Asked['ranges'] = {}; for (const k of Object.keys(MEASURES) as Measure[]) { const m = /^(\d*)-(\d*)$/.exec(q.get(k) ?? ''); if (m && (m[1] || m[2])) ranges[k] = [m[1] ? Number(m[1]) : null, m[2] ? Number(m[2]) : null]; }
      return send(200, await ptb.find({ code: q.get('code') ?? '', human: !!q.get('human'), certain: !!q.get('certain'), clean: !!q.get('clean'), ranges, from: Math.max(0, Number(q.get('from')) || 0) }, here()));
    }
    throw new Refused(404, 'there is no such thing');
  } catch (e) { send(e instanceof Refused ? e.code : 502, { error: (e as Error).message }); }
}

/** Finding a clip in The POCUS Atlas: what matches, one to look at, and one to keep. */
export async function answerClip(root: string, atlas: Atlas, req: IncomingMessage, res: ServerResponse) {
  const send = (code: number, what: Buffer | object) => { res.writeHead(code, { 'content-type': Buffer.isBuffer(what) ? 'image/gif' : 'application/json', 'cache-control': 'no-store' }); res.end(Buffer.isBuffer(what) ? what : JSON.stringify(what)); };
  try {
    fromThisPage(req); const u = new URL(req.url!, 'http://localhost'), q = u.searchParams, [, what, id] = /^\/__clip\/([a-z]+)(?:\/([\w-]+))?$/.exec(u.pathname) ?? [];
    const here = () => new Map(itemDirs(root).map((d) => readItem(d).item).filter((i) => i?.source.site === 'pocus-atlas' && i.source.ref).map((i) => [i!.source.ref!, i!.id]));
    if (req.method === 'POST' && what === 'add' && id) {
      ours(req); const had = here().get(id); if (had) return send(200, readItem(path.join(root, 'items', had)).item!);
      const { author } = JSON.parse(await body(req)) as { author?: string }, { item, bytes } = await atlas.item(id, String(author ?? ''), today()), whole = { ...item, id: nameFor(root, item.title, 'clip') } as Item & { kind: 'clip' };
      addItem(root, whole, { [whole.media.file]: bytes, [whole.derived!.tracks]: JSON.stringify({ for: outlinesOf(whole), paths: {} } satisfies Tracks) }); return send(200, whole);
    }
    if (req.method !== 'GET') throw new Refused(405, 'can’t do that');
    if (what === 'search') return send(200, await atlas.find({ topic: q.get('topic') ?? '', words: (q.get('words') ?? '').slice(0, 200), from: Math.max(0, Number(q.get('from')) || 0) }, here()));
    if (what === 'gif' && id) return send(200, await atlas.gif(id));
    throw new Refused(404, 'there is no such thing');
  } catch (e) { send(e instanceof Refused ? e.code : 502, { error: (e as Error).message }); }
}

/** What Casebook has of ours, if it's on this computer. */
const placesIn = (root: string, items: Item[]) => { const at = casebookAt(root); return at ? inCasebook(at, items) : null; };
const quoted = (s: string[]) => { const q = s.map((x) => `“${x}”`); return q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q.at(-1)}` : q[0]!; };

export async function answer(root: string, atlas: Atlas, req: IncomingMessage, res: ServerResponse) {
  const send = (code: number, what: Buffer | string | object, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(Buffer.isBuffer(what) || typeof what === 'string' ? what : JSON.stringify(what)); };
  try {
    // A page elsewhere, open in the same browser, can't read from this or write to it.
    fromThisPage(req);
    const [, id = '', file] = /^\/__items\/([a-z0-9-]+)(?:\/([\w-]+(?:\.[\w-]+)+))?$/.exec(new URL(req.url!, 'http://localhost').pathname) ?? [], dir = path.join(root, 'items', id);
    if (req.method === 'POST' && id === 'new' && !file) {
      ours(req);
      const { about, picture } = JSON.parse(await body(req)) as { about: Brought; picture: string }, need = Object.entries(missing(about)), bytes = Buffer.from(picture, 'base64'), size = pictureSize(bytes);
      if (need.length) throw new Refused(400, need.map(([k, v]) => `${k}: ${v}`).join(', '));
      if (!size) throw new Refused(400, 'only a PNG or JPEG can be kept');
      const item = broughtItem(about, { file: `image.${size.type}`, sha256: sha256(bytes), width: size.width, height: size.height }, nameFor(root, about.title, 'picture'), today());
      addItem(root, item, { [item.media.file]: bytes });
      return send(200, item);
    }
    if (req.method === 'GET' && id === 'list' && !file) return send(200, itemDirs(root).map((d) => readItem(d).item).filter(Boolean));
    if (req.method === 'GET' && id === 'casebook' && !file) return send(200, placesIn(root, itemDirs(root).map((d) => readItem(d).item).filter((i) => i !== null)) ?? 'null');
    if (req.method === 'POST' && id === 'casebook' && !file) {
      ours(req); const { id: which, ...sent } = JSON.parse(await body(req)) as { id: string } & Sent, at = casebookAt(root), from = path.join(root, 'items', path.basename(String(which))), item = fs.existsSync(from) ? readItem(from).item : null;
      if (!at) throw new Refused(404, 'there’s no Casebook on this computer'); if (!item) throw new Refused(404, 'there is no such item'); const no = whyNot(item); if (no) throw new Refused(400, no);
      try { return send(200, putIn(at, item, from, sent)); } catch (e) { throw new Refused(409, (e as Error).message); }
    }
    if (!id || !fs.existsSync(path.join(dir, 'item.json'))) throw new Refused(404, 'there is no such item');
    if (req.method === 'GET' && file === DETECTED && !fs.existsSync(path.join(dir, file))) return send(200, 'null');
    if (req.method === 'GET' && file) {
      const f = path.join(dir, file), type = TYPES[file.split('.').pop()!];
      if (!type || !fs.existsSync(f)) throw new Refused(404, 'there is no such file');
      return send(200, fs.readFileSync(f), type);
    }
    if (req.method === 'PUT' && file === DETECTED) {
      ours(req); const d = JSON.parse(await body(req)) as Detected; if (d?.for !== readItem(dir).item?.media.sha256 || !Array.isArray(d.found)) throw new Refused(400, 'that’s about another picture');
      swapIn(path.join(dir, DETECTED), JSON.stringify(d)); return send(200, { saved: file });
    }
    // The picture itself, with something in it painted over. What was there isn't kept anywhere: that's the point.
    if (req.method === 'POST' && !file) {
      ours(req); const { picture } = JSON.parse(await body(req)) as { picture: string }, bytes = Buffer.from(picture, 'base64'), was = readItem(dir).item;
      if (was?.kind === 'clip') return send(200, repainted(dir, was, bytes, atlas)); const size = pictureSize(bytes);
      if (was?.kind !== 'image') throw new Refused(400, 'only a picture or a clip can be redacted'); if (!size || size.width !== was.media.width || size.height !== was.media.height) throw new Refused(400, 'that isn’t the same picture');
      const media = { ...was.media, file: `image.${size.type}`, sha256: sha256(bytes) }, seen = path.join(dir, DETECTED); swapIn(path.join(dir, media.file), bytes); swapIn(path.join(dir, 'item.json'), pretty({ ...was, checked: null, media })); if (was.media.file !== media.file) fs.rmSync(path.join(dir, was.media.file));
      if (fs.existsSync(seen)) swapIn(seen, JSON.stringify({ ...JSON.parse(fs.readFileSync(seen, 'utf8')), for: media.sha256 })); return send(200, media);
    }
    if (req.method === 'PUT' && !file) {
      ours(req);
      const { item, tracks } = JSON.parse(await body(req)) as { item: Item; tracks: Omit<Tracks, 'for'> | null }, was = readItem(dir).item;
      if (!was) throw new Refused(409, 'what’s on disk isn’t well formed. Run pnpm check');
      const next = itemSchema.safeParse({ ...was, title: item.title, alt: item.alt, checked: item.checked, marks: item.marks, ...(was.kind === 'image' && item.kind === 'image' && { view: item.view }), ...(was.kind === 'clip' && item.kind === 'clip' && { view: trimmed(was.view, item.view?.trim) }) });
      if (!next.success) throw new Refused(400, problemsIn(next.error).join('; '));
      if (next.data.kind === 'clip' && next.data.derived && tracks) fs.writeFileSync(path.join(dir, next.data.derived.tracks), JSON.stringify({ for: outlinesOf(next.data), paths: tracks.paths, ...(tracks.places && { places: tracks.places }) } satisfies Tracks));
      swapIn(path.join(dir, 'item.json'), pretty(next.data));
      return send(200, { saved: `items/${id}/` });
    }
    // Gone for good, unless a case would be left without its original.
    if (req.method === 'DELETE' && !file) {
      ours(req); const item = readItem(dir).item, used = item && placesIn(root, [item])?.[id]?.cases; if (used?.length) throw new Refused(409, `Casebook uses it in ${quoted(used)}`);
      fs.rmSync(dir, { recursive: true }); return send(200, { deleted: id });
    }
    throw new Refused(405, 'can’t do that');
  } catch (e) {
    if (!(e instanceof Refused)) console.error(e);
    send(e instanceof Refused ? e.code : 500, { error: (e as Error).message });
  }
}

export function items(root: string, cache: string, demo: boolean): Plugin {
  const models = path.join(cache, 'models/'), ptb = new PtbXl(path.join(cache, 'ptb-xl')), atlas = new Atlas(path.join(cache, 'pocus-atlas'));
  return {
    name: 'casebook-media-items',
    enforce: 'post', // after Vite has made the page, so there is a page to pack everything into
    configureServer(server) { const pages = new Pages(server.ws); server.middlewares.use((req, res, next) => (req.url === '/mcp' ? void answerMcp(pages, req, res) : req.url?.startsWith('/__items/') ? void answer(root, atlas, req, res) : req.url?.startsWith('/__ecg/') ? void answerEcg(root, ptb, req, res) : req.url?.startsWith('/__clip/') ? void answerClip(root, atlas, req, res) : req.url?.startsWith('/__trace/') ? void answerTrace(models, req, res) : next())); },
    resolveId: (id) => (id === 'virtual:items' ? '\0items' : null),
    load(id) {
      if (id !== '\0items') return null;
      if (!demo) return 'export default null';
      // The demo carries everything it shows. Only the files a page needs: not the sheet, which is worked out from the clip.
      const all = itemDirs(root).map((d) => ({ d, item: readItem(d).item! })), files: Record<string, string> = {};
      for (const { d, item } of all) for (const f of [item.media.file, ...(item.kind === 'clip' && item.derived ? [item.derived.tracks, ...(item.derived.sheet ? [item.derived.sheet.file] : [])] : [])]) files[`${item.id}/${f}`] = `data:${TYPES[f.split('.').pop()!]};base64,${fs.readFileSync(path.join(d, f)).toString('base64')}`;
      return `export default JSON.parse(${JSON.stringify(JSON.stringify({ items: all.map((a) => a.item), files }))})`;
    },
    // One file, so it can be opened or sent as it is.
    generateBundle(_, bundle) {
      if (!demo) return;
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (html?.type !== 'asset') return;
      let page = String(html.source);
      for (const [name, f] of Object.entries(bundle)) {
        if (f.type === 'chunk') page = page.replace(/<script type="module"[^>]*><\/script>/, '').replace('</body>', () => `<script type="module">${f.code.replace(/<\/script/g, '<\\/script')}</script></body>`);
        else if (name.endsWith('.css')) page = page.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(f.source)}</style>`);
        if (f !== html) delete bundle[name];
      }
      html.source = page;
    },
  };
}
