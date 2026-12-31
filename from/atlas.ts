/**
 * The POCUS Atlas: about 1,450 ultrasound clips from named contributors, CC BY-NC 4.0, to find one to mark up. They're
 * listed from its public site map, asked for once a week, and a clip is fetched the first time it's looked at. Both are
 * kept in .cache/pocus-atlas. Its robots.txt puts its data feeds off limits to scripts, so they aren't used.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GifReader } from 'omggif';
import type { ClipItem } from '../format/schema.ts';
import { sha256 } from '../format/store.ts';
import { SITES } from './sources.ts';

const SITE = 'https://www.thepocusatlas.com', HOST = 'https://images.squarespace-cdn.com/content/v1/58118909e3df282037abfad7/', WEEK = 7 * 864e5, PAGE = 40, BIG = 60e6;
/** Its galleries, in the order an emergency department would want them, and what a clip from each is of without saying what's wrong. */
const TOPICS: Record<string, { from: string[]; of: string }> = {
  'Heart: normal': { from: ['normal-cardiac-anatomy'], of: 'heart' }, 'Heart: left ventricle': { from: ['left-ventricular-dysfunction'], of: 'heart' }, 'Heart: right ventricle': { from: ['right-ventricular-dysfunction'], of: 'heart' },
  'Heart: pericardium': { from: ['pericardial-disease'], of: 'heart' }, 'Heart: valves': { from: ['valvulopathy'], of: 'heart' }, 'Heart: aorta': { from: ['thoracic-aorta-pathology'], of: 'heart' }, 'Heart: other': { from: ['other-cardiac-pathology', 'cardiac-tumors', 'tee', 'echocardiography'], of: 'heart' },
  'IVC and veins': { from: ['ivc-abnormal-venous-waveforms'], of: 'great veins' }, Aorta: { from: ['aorta'], of: 'aorta' }, Trauma: { from: ['trauma', 'pedstrauma'], of: 'trunk' }, Lung: { from: ['lung', 'pedslung'], of: 'chest' }, DVT: { from: ['dvt'], of: 'limb veins' },
  'Kidney and bladder': { from: ['renal', 'pedsgenit'], of: 'kidneys or bladder' }, 'Liver and gallbladder': { from: ['hepatobiliary', 'pedsbiliary'], of: 'upper abdomen' }, Bowel: { from: ['bowel', 'pedsgastrointestinal'], of: 'abdomen' }, 'Pregnancy and gynaecology': { from: ['obgyn'], of: 'pelvis' }, Eye: { from: ['ocular', 'pedsorbital'], of: 'eye' },
  'Soft tissue and joints': { from: ['softtissuemsk', 'softtissue-msk', 'pedsmsk', 'pedssoft-tissue', 'shoulder-gallery', 'knee-gallery'], of: 'soft tissues' }, 'Children: heart': { from: ['pedscardiac'], of: 'heart' }, Other: { from: [], of: 'body' },
};
const topicOf = new Map(Object.entries(TOPICS).flatMap(([t, { from }]) => from.map((p) => [p, t])));
/** Not clips to mark up: drawn on already, procedures, tests, adverts. */
const SKIP = /^(blog|nerve|pedsnerve|merch|home|ea-|bb-|jr-|atlas-jr|image-review|for-review|new-gallery|custom|hocus|what-are|viewing|covid|y-m|ob-dating|procedures|hepatobiliary-test|colorized)/;

export interface Clip { id: string; title: string; /** What the Atlas says of it, without its contributor. */ says: string; /** As the Atlas credits them, as best as can be told. */ author: string; topic: string; page: string; file: string }
/** As the page gets it. here: what it's called in this library, if it's in it. */
export type Shown = Omit<Clip, 'file'> & { here: string | null };
export interface Answer { total: number; clips: Shown[]; topics: { name: string; count: number }[] }

const plain = (s = '') => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, '’').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const LETTERS = String.raw`(?:MD|DO|MBChB|MBBS|MBBCh|BMBS|BM|MRCP|FRCEM|FACEM|FACEP|FAAEM|FCEM|CCPU|DDU|PhD|MPH|MSc|MS|BSc|PA-C|PA|RN|NP|RDMS|RDCS|RVT|MS-?[1-4]|PGY-?\d|M\.D\.?|D\.O\.?|(?:EM |Pediatric )?(?:Emergency|Ultrasound) (?:Physician|Medicine|Registrar|Fellow)|EM PGY-?\d)`, NAME = String.raw`\p{Lu}[\p{L}’'.-]*(?:\s+(?:(?:de|del|van|von|al|el|bin)\s+)?\p{Lu}[\p{L}’'.-]*){1,3}`;
const CREDIT = new RegExp(String.raw`(?:(?:(?:image|clip|case|video)s?\s+)?(?:courtesy of|contributed by|contributors?|submitted by|credit|by):?\s+)?(?:(?:Drs?\.?|Prof\.?)\s+${NAME}|${NAME}[\s,;–-]+${LETTERS}(?![\p{L}])|${NAME}\s*[(,]?\s*@\w+)`, 'gu');
/** Someone named without letters, before the first who has some. */
const JOINED = new RegExp(String.raw`[.!?)]\s+(${NAME}(?:\s*[-–]\s*MS-?\d)?(?:,|;|\s+and|\s*&)\s+)$`, 'u');
/** Captions run straight on into who sent the clip in. It's the end of it, from the first name after which nothing more is described. */
export function creditIn(caption: string, title = ''): { says: string; author: string } {
  // Some begin by repeating the title, whose capitals look like a name.
  if (title && caption.toLowerCase().startsWith(title.toLowerCase())) { const c = creditIn(caption.slice(title.length).replace(/^[\s.:–-]+/, '')); if (c.author) return c; }
  for (const m of caption.matchAll(CREDIT)) { const rest = caption.slice(m.index); if (/(?:\b[a-z]{2,}\b[ ,]+){5}/.test(rest)) continue; const before = caption.slice(0, m.index), also = JOINED.exec(before); if (also) return { says: before.slice(0, also.index + 1).trim(), author: `${also[1]!}${rest}`.replace(/[\s.]+$/, '').slice(0, 200) }; return { says: before.replace(/(?:[\s.;](?:(?:image|clip|case|video)s?|contribut(?:ed|ors?)(?: by)?|submitted(?: by)?|credits?):?)?[\s,;–-]*$/i, (m) => (m.startsWith('.') ? '.' : '')), author: rest.replace(/^(?:(?:image|clip|case|video)s?\s+)?(?:courtesy of|contributed by|contributors?|submitted by|credit|by):?\s+/i, '').replace(/\s*(?:View his|View her|See) original post.*$/i, '').replace(/[\s.]+$/, '').slice(0, 200) }; }
  // Or no more than a name.
  const last = new RegExp(String.raw`[.!?)]\s+(${NAME})\.?$`, 'u').exec(caption); return last ? { says: caption.slice(0, last.index + 1), author: last[1]! } : { says: caption, author: '' };
}
export function readMap(xml: string): Clip[] {
  const out = new Map<string, Clip>(), pick = (s: string, tag: string) => plain(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(s)?.[1]);
  for (const [, u] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const page = pick(u!, 'loc').replace(SITE, ''), slug = page.split('/')[1] ?? ''; if (SKIP.test(slug)) continue; const topic = topicOf.get(slug) ?? 'Other';
    for (const [, im] of u!.matchAll(/<image:image>([\s\S]*?)<\/image:image>/g)) {
      const file = pick(im!, 'image:loc'), id = /^([\w-]+)\/[^/]+\.gif$/i.exec(file.startsWith(HOST) ? file.slice(HOST.length) : '')?.[1]; if (!id) continue;
      const caption = pick(im!, 'image:caption'), raw = pick(im!, 'image:title').replace(/^.*? - (?=.)/, ''), title = !raw || /\.gif$|^image-asset|^ezgif/i.test(raw) ? caption.split(/[.:]/)[0]!.slice(0, 90) || 'No title' : raw, was = out.get(id);
      if (!caption && title === raw && topic === 'Other') continue;
      if (!was || (was.topic === 'Other' && topic !== 'Other') || (!was.says && caption)) out.set(id, { id, title, ...creditIn(caption, raw), topic: topic === 'Other' && was ? was.topic : topic, page: SITE + page, file });
    }
  }
  const order = Object.keys(TOPICS); return [...out.values()].sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic));
}
/** Views go by several names. */
const SAME = [['plax', 'psla', 'parasternal long'], ['psax', 'pssa', 'parasternal short'], ['a4c', 'apical four', 'apical 4'], ['subcostal', 'subxiphoid'], ['lv', 'left ventric'], ['rv', 'right ventric'], ['ef', 'ejection fraction'], ['aaa', 'aortic aneurysm'], ['pe', 'pulmonary embol'], ['dvt', 'deep vein', 'deep venous'], ['oedema', 'edema'], ['haem', 'hem'], ['paed', 'ped'], ['tumour', 'tumor'], ['foetal', 'fetal'], ['oesoph', 'esoph']];
/** Every word has to be there, or another way of saying it. Those with them in the title come first. */
export function search(clips: Clip[], a: { topic: string; words: string }): Clip[] {
  let left = ` ${a.words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `; const wants: string[][] = [];
  for (const same of SAME) for (const w of same) { const at = left.indexOf(` ${w}`); if (at >= 0 && (w.length > 3 || left[at + 1 + w.length] === ' ')) { wants.push(same); left = left.slice(0, at) + left.slice(at + 1 + w.length).replace(/^\S*/, ''); break; } }
  for (const w of left.split(' ')) if (w) wants.push([w]);
  const holds = (text: string) => { const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `; return (w: string[]) => w.some((x) => t.includes(x.length > 3 ? ` ${x}` : ` ${x} `)); };
  const found = clips.flatMap((c, i) => { if (a.topic && c.topic !== a.topic) return []; const all = holds(`${c.title} ${c.says} ${c.topic}`); if (!wants.every(all)) return []; return [{ c, i, n: wants.filter(holds(c.title)).length }]; });
  return found.sort((x, y) => y.n - x.n || x.i - y.i).map((x) => x.c);
}

export class Atlas {
  private dir: string; private clips: { at: number; list: Promise<Clip[]> } | null = null;
  constructor(dir: string) { this.dir = dir; }
  private async fetched(url: string) { const r = await fetch(url).catch(() => null); if (!r) throw new Error('There’s no connection to The POCUS Atlas'); if (!r.ok) throw new Error(`The POCUS Atlas answered ${r.status}. Try again in a minute`); if (Number(r.headers.get('content-length')) > BIG) throw new Error('That clip is too big'); return Buffer.from(await r.arrayBuffer()); }
  /** Written beside it, then swapped in, so half a file can't be mistaken for one. */
  private keep(at: string, data: Buffer) { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(`${at}.part`, data); fs.renameSync(`${at}.part`, at); }
  all(): Promise<Clip[]> {
    if (this.clips && Date.now() - this.clips.at < WEEK) return this.clips.list;
    const at = path.join(this.dir, 'sitemap.xml'), old = !fs.existsSync(at) || Date.now() - fs.statSync(at).mtimeMs > WEEK;
    const list = (async () => { if (old) try { const b = await this.fetched(`${SITE}/sitemap.xml`); if (!readMap(b.toString()).length) throw new Error('The POCUS Atlas has changed how it lists its clips'); this.keep(at, b); } catch (e) { if (!fs.existsSync(at)) throw e; /* Last week's will do. */ } return readMap(fs.readFileSync(at, 'utf8')); })();
    this.clips = { at: Date.now(), list }; list.catch(() => { this.clips = null; }); return list;
  }
  async find(a: { topic: string; words: string; from: number }, here: Map<string, string>): Promise<Answer> {
    const all = await this.all(), found = search(all, a);
    return { total: found.length, clips: found.slice(a.from, a.from + PAGE).map(({ file: _, ...c }) => ({ ...c, here: here.get(c.id) ?? null })), topics: Object.keys(TOPICS).map((name) => ({ name, count: all.filter((c) => c.topic === name).length })).filter((t) => t.count) };
  }
  private async one(id: string) { const c = (await this.all()).find((x) => x.id === id); if (!c) throw new Error('The POCUS Atlas has no such clip'); return c; }
  /** Lets go of the copy of one that's kept, if there is one. */
  forget(id: string) { fs.rmSync(path.join(this.dir, `${sha256(id).slice(0, 24)}.gif`), { force: true }); }
  async gif(id: string): Promise<Buffer> {
    const c = await this.one(id), at = path.join(this.dir, `${sha256(id).slice(0, 24)}.gif`); if (!fs.existsSync(at)) { const b = await this.fetched(c.file); if (b.subarray(0, 4).toString() !== 'GIF8') throw new Error('That isn’t a clip'); this.keep(at, b); } return fs.readFileSync(at);
  }
  /** Ready to keep. Its title and description say what part it's of, never what's found: that's in the panel about it. */
  async item(id: string, author: string, saved: string): Promise<{ item: Omit<ClipItem, 'id'>; bytes: Buffer }> {
    const c = await this.one(id), who = (author.trim() || c.author).slice(0, 200); if (!who) throw new Error('Say who contributed it, for the credit');
    const bytes = await this.gif(id), g = new GifReader(bytes), n = g.numFrames(); if (n < 2) throw new Error('That’s a still picture, not a clip'); let took = 0; for (let i = 0; i < n; i++) took += g.frameInfo(i).delay || 10;
    const url = c.page, of = TOPICS[c.topic]!.of, credit = SITES.find((s) => s.id === 'pocus-atlas')!.credit({ author: who, url }).map((p, i) => (i ? p : { ...p, text: 'Clip' }));
    return { bytes, item: { format: 2, kind: 'clip', title: `Ultrasound of the ${of}`, alt: `Moving ultrasound of the ${of}.`, source: { site: 'pocus-atlas', ref: id, url, author: who, saved, says: `${c.title}.${c.says ? ` ${c.says}` : ''}`.replace(/\.\.$/, '.') }, licence: 'CC BY-NC 4.0', credit, checked: null, media: { file: 'source.gif', sha256: sha256(bytes), width: g.width, height: g.height, frames: n, fps: Math.round((1000 * n) / took) / 10 }, derived: { tracks: 'tracks.json' }, marks: [] } };
  }
}
