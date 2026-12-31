/**
 * Finds the pictures behind a link, on NC Commons or Wikimedia Commons: both hold openly licensed copies and let any web
 * page ask them questions. NC Commons has many of Radiopaedia's cases, so a Radiopaedia link is looked up there, by the
 * address each copy says it came from. Radiopaedia itself is never contacted. Runs in the page: no server needed.
 */
import { LICENCES, type Licence } from '../format/licences.ts';
import { plainUrl, siteOf, type Brought } from './sources.ts';

export type Wiki = 'nc' | 'wikimedia';
const API: Record<Wiki, string> = { nc: 'https://nccommons.org/w/api.php', wikimedia: 'https://commons.wikimedia.org/w/api.php' };
const HOSTS: Record<string, Wiki> = { 'nccommons.org': 'nc', 'commons.wikimedia.org': 'wikimedia', 'commons.m.wikimedia.org': 'wikimedia', 'upload.wikimedia.org': 'wikimedia' };
export const NAMES: Record<Wiki, string> = { nc: 'NC Commons', wikimedia: 'Wikimedia Commons' };

export type Link = { by: 'file' | 'category'; wiki: Wiki; title: string } | { by: 'case'; ref: string } | { by: 'address'; slug: string } | { by: 'none'; why: string };
/** What a link points at. null: nowhere we can look, so the picture has to be copied by hand. */
export function readLink(address: string): Link | null {
  const site = siteOf(address); if (!site) return null;
  const u = new URL(address), wiki = HOSTS[u.hostname.replace(/^www\./, '')];
  const tidy = (t: string) => { try { t = decodeURIComponent(t); } catch { /* as it is */ } return t.replace(/_/g, ' ').trim(); };
  if (site.id === 'radiopaedia') {
    const what = /^\/cases\/([a-z0-9-]+)/i.exec(u.pathname)?.[1]?.toLowerCase();
    return !what ? { by: 'none', why: 'That isn’t a link to a case' } : /^\d+$/.test(what) ? { by: 'case', ref: what } : { by: 'address', slug: what };
  }
  if (!wiki) return null;
  // A picture opened over a page is named after the #; a picture's own file is named last, but one before that if it's a shrunken copy.
  const said = [/^#(?:mediaviewer|\/media)\/(File:.+)$/.exec(u.hash)?.[1], u.searchParams.get('title'), /^\/wiki\/(.+)$/.exec(u.pathname)?.[1]].find((t) => t && /^(File|Category)(:|%3A)/i.test(t));
  if (said) { const t = tidy(said), file = /^file:/i.test(t); return { by: file ? 'file' : 'category', wiki, title: `${file ? 'File' : 'Category'}:${t.slice(t.indexOf(':') + 1).trim()}` }; }
  const parts = u.pathname.split('/'), own = /\.(jpe?g|png|webp|gif)$/i.test(u.pathname) && (wiki === 'nc' ? parts[1] === 'm' : u.hostname === 'upload.wikimedia.org') ? parts.at(parts.includes('thumb') ? -2 : -1) : undefined;
  return own ? { by: 'file', wiki, title: `File:${tidy(own)}` } : { by: 'none', why: `That isn’t a link to a picture or case` };
}

export interface Picture { title: string; /** Under it in the list: its number in a stack, or what sort of picture it is. */ name: string; url: string; }
export interface Series { label: string; pictures: Picture[] }
export interface Found { wiki: Wiki; name: string; series: Series[]; /** The picture the link itself was to. */ at: string | null; /** There were too many to list. */ cut: boolean }

type Page = { title: string; missing?: boolean; ns: number; imageinfo?: { url: string; thumburl?: string; width: number; height: number; mime: string; extmetadata?: Record<string, { value: unknown }> }[]; revisions?: { slots: { main: { content: string } } }[] };
/** Asks a wiki a question. Swapped out in tests. */
export type Ask = (wiki: Wiki, q: Record<string, string>) => Promise<any>;
export const ask: Ask = async (wiki, q) => {
  const r = await fetch(`${API[wiki]}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...q })}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }).catch(() => { throw new Error(`${NAMES[wiki]} didn’t answer`); });
  if (!r.ok) throw new Error(`${NAMES[wiki]} answered ${r.status}`);
  const j = await r.json(); if (j.error) throw new Error(`${NAMES[wiki]} couldn’t do that: ${j.error.info}`); return j;
};

const DRAWABLE = /^image\/(jpeg|png|webp|gif)$/, byNumber = new Intl.Collator('en', { numeric: true }).compare;
// Wikimedia sends back a shrunken copy of anything vast. NC Commons only lets a page read its full-sized ones.
const INFO = (wiki: Wiki): Record<string, string> => ({ prop: 'imageinfo', iiprop: 'url|size|mime', ...(wiki === 'wikimedia' && { iiurlwidth: '1600' }) });
const urlOf = (p: Page) => { const i = p.imageinfo![0]!; return i.thumburl && i.width > 1600 ? i.thumburl : i.url; };
const NAMED = /^File:(.*) \(Radiopaedia (\d+)(?:-(\d+))?(?: (.*?))??(?: ?(\d+))?\)\.\w+$/;

/** Sorts a case's pictures into its stacks, in order. Pictures on their own go together, each under its own name. */
export function sortOut(pages: Page[]): Series[] {
  const stacks = new Map<string, { study: string; plane: string; pictures: Picture[] }>();
  for (const p of pages.filter((x) => DRAWABLE.test(x.imageinfo?.[0]?.mime ?? '')).sort((a, b) => byNumber(a.title, b.title))) {
    const m = NAMED.exec(p.title), study = m?.[3] ?? '', plane = m?.[4] && m[4] !== 'None' ? m[4] : '', key = `${study}/${plane}`;
    if (!stacks.has(key)) stacks.set(key, { study, plane, pictures: [] });
    stacks.get(key)!.pictures.push({ title: p.title, url: urlOf(p), name: m ? (m[5] ?? '') : p.title.replace(/^File:|\.\w+$/g, '') });
  }
  const all = [...stacks.values()], studies = [...new Set(all.map((s) => s.study))].sort(byNumber), alone = all.filter((s) => s.pictures.length === 1), many = all.filter((s) => !alone.includes(s));
  return [
    ...many.map((s) => ({ label: `${s.plane || 'Pictures'}${many.some((o) => o !== s && o.plane === s.plane) ? `, scan ${studies.indexOf(s.study) + 1}` : ''}`, pictures: s.pictures })).sort((a, b) => b.pictures.length - a.pictures.length),
    ...(alone.length ? [{ label: many.length ? 'On their own' : 'Pictures', pictures: alone.map((s) => ({ ...s.pictures[0]!, name: s.plane || s.pictures[0]!.name })) }] : []),
  ];
}

/** Everything in a category, a page of answers at a time. */
async function inCategory(wiki: Wiki, title: string, ask: Ask): Promise<{ pages: Page[]; cut: boolean }> {
  const pages: Page[] = []; let more: Record<string, string> | undefined = {};
  for (let i = 0; i < 4 && more; i++) { const r = await ask(wiki, { generator: 'categorymembers', gcmtitle: title, gcmtype: 'file', gcmlimit: wiki === 'nc' ? '500' : '100', ...INFO(wiki), ...more }); pages.push(...((r.query?.pages ?? []) as Page[])); more = r.continue; }
  return { pages, cut: !!more };
}
/** The page on NC Commons for a Radiopaedia case, by its number. */
async function caseCategory(ref: string, ask: Ask): Promise<string | null> {
  return (await ask('nc', { list: 'allpages', apnamespace: '14', apprefix: `Radiopaedia case ${ref} `, aplimit: '1' })).query?.allpages?.[0]?.title ?? null;
}
const bare = (title: string) => title.replace(/^Category:(Radiopaedia case \d+ )?/, '');
const slugOf = (url: string) => /radiopaedia\.org\/cases\/([a-z0-9-]+)/i.exec(url)?.[1]?.toLowerCase();

export async function findPictures(link: Exclude<Link, { by: 'none' }>, how: Ask = ask): Promise<Found> {
  const none = new Error('No copy of that case on NC Commons. Paste the picture below instead');
  let wiki: Wiki = 'nc', category: string | null = null, at: string | null = null;
  if (link.by === 'address') {
    // Its answers start the same, not just match: look through them for this very case.
    let ref: string | undefined, more: Record<string, string> | undefined = {};
    for (let i = 0; i < 8 && more && !ref; i++) { const r = await how('nc', { list: 'exturlusage', euprotocol: 'https', euquery: `radiopaedia.org/cases/${link.slug}`, eunamespace: '6', eulimit: '500', ...more }); ref = (r.query?.exturlusage as { url: string; title: string }[] ?? []).filter((x) => slugOf(x.url) === link.slug).map((x) => NAMED.exec(x.title)?.[2]).find(Boolean); more = r.continue; }
    if (!ref) throw none; category = await caseCategory(ref, how); if (!category) throw none;
  } else if (link.by === 'case') { category = await caseCategory(link.ref, how); if (!category) throw none; }
  else if (link.by === 'category') { wiki = link.wiki; category = link.title; }
  else {
    wiki = link.wiki; at = link.title; const ref = wiki === 'nc' && NAMED.exec(link.title)?.[2]; category = ref ? await caseCategory(ref, how) : null;
    if (!category) {
      const p = (await how(wiki, { titles: link.title, ...INFO(wiki) })).query?.pages?.[0] as Page | undefined;
      if (!p?.imageinfo) throw new Error(`${NAMES[wiki]} has no picture by that name`);
      if (!DRAWABLE.test(p.imageinfo[0]!.mime)) throw new Error('That isn’t a JPEG, PNG, WebP or GIF');
      return { wiki, name: p.title.replace(/^File:|\.\w+$/g, ''), series: sortOut([p]), at: p.title, cut: false };
    }
  }
  const { pages, cut } = await inCategory(wiki, category, how), series = sortOut(pages);
  if (!series.length) {
    const info = (await how(wiki, { titles: category, prop: 'categoryinfo' })).query?.pages?.[0]?.categoryinfo;
    throw new Error(info?.subcats ? `That’s a list of ${info.subcats.toLocaleString('en-GB')} cases. Paste a link to one of them` : 'No usable pictures there');
  }
  return { wiki, name: bare(category), series, at: at && series.some((s) => s.pictures.some((p) => p.title === at)) ? at : null, cut };
}

/** Words without the wiki's or the web's markup. Shown as text, never as a page. */
const words = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\{\{\w+\|(?:1=)?([^{}]*)\}\}/g, '$1').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+ ([^\]]*)\]/g, '$1').replace(/&(?:#(\d+)|(amp|lt|gt|quot|nbsp));/g, (_, n: string, w: string) => (n ? String.fromCodePoint(Math.min(Number(n), 0x10ffff)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' } as Record<string, string>)[w]!)).replace(/\s+/g, ' ').trim();
/** Only a licence we know, exactly: one adapted to a country, or that forbids changes, isn't the same licence. */
export function licenceOf(said: string): Licence | null {
  const s = said.trim().toUpperCase().replace(/^CC-/, 'CC ').replace(/[-\s]+(?=\d)/, ' ').replace(/^CC0$/, 'CC0 1.0').replace(/^CC ZERO.*$/, 'CC0 1.0');
  return (Object.keys(LICENCES) as Licence[]).find((l) => l.toUpperCase() === s) ?? null;
}

export type Details = Omit<Brought, 'title' | 'alt'> & { title: string; alt: string; says: string };
/** Who made a picture, its licence, and what its page says of it. Refuses one whose licence it can't be sure of. */
export function readDetails(wiki: Wiki, title: string, wikitext: string, meta: Record<string, { value: unknown }> = {}): Details {
  const line = (k: string) => words(new RegExp(`^\\*\\s*${k}:[ \\t]*(.*)$`, 'mi').exec(wikitext)?.[1] ?? ''), field = (k: string) => new RegExp(`^\\|\\s*${k}\\s*=[ \\t]*(.*)$`, 'mi').exec(wikitext)?.[1] ?? '', value = (k: string) => words(String(meta[k]?.value ?? ''));
  const page = `https://${wiki === 'nc' ? 'nccommons.org' : 'commons.wikimedia.org'}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%3A/g, ':')}`;
  // Every licence it's tagged with, but not {{PD-medical}}: that's a view on scans in general, not what the author chose.
  const said = wiki === 'wikimedia' ? [value('LicenseShortName')] : [...wikitext.matchAll(/\{\{\s*(CC-[\w.-]+|CC0|Cc-[\w.-]+)\s*[|}]/gi)].map((m) => m[1]!), licence = said.map(licenceOf).find(Boolean);
  if (!licence) throw new Error(`Can’t use that one: its licence ${said.filter(Boolean).length ? `(${said.join(', ')}) isn’t allowed` : 'isn’t clear from its page'}`);
  const from = /https?:\/\/radiopaedia\.org\/cases\/[a-z0-9-]+/i.exec(field('Source'))?.[0] ?? (wiki === 'nc' ? /https?:\/\/radiopaedia\.org\/cases\/[a-z0-9-]+/i.exec(wikitext)?.[0] : undefined), ref = wiki === 'nc' ? (NAMED.exec(title)?.[2] ?? '') : '', theirs = !!from && !!ref;
  if (theirs && licence !== 'CC BY-NC-SA 3.0') throw new Error('Can’t use that one: its licence isn’t the one Radiopaedia gives');
  const kind = line('Modality'), plane = line('Plane projection'), extra = line('Aux modality'), scan = /^(CT|MRI|X-ray|Ultrasound|Fluoroscopy|Mammography|Angiography.*|DSA.*|Nuclear medicine|PET.*)$/i.test(kind) ? kind : /^(axial|sagittal|coronal)$/i.test(plane) ? 'Scan' : '', view = scan && [scan, plane.toLowerCase(), extra].filter(Boolean).join(', ');
  const findings = line('Findings') || (wiki === 'wikimedia' ? value('ImageDescription') : words(field('Description')));
  return {
    site: theirs ? 'radiopaedia' : wiki === 'nc' ? 'nc-commons' : 'wikimedia-commons', url: theirs ? plainUrl(from) : page, ref, licence,
    author: wiki === 'nc' ? words(field('Author')) : value('Artist').replace(/ \(talk\)$/, ''),
    title: view, alt: findings || (view && `${view}.`),
    says: findings, ...(theirs && { copy: page }),
  };
}
export async function detailsOf(wiki: Wiki, title: string, how: Ask = ask): Promise<Details> {
  const p = (await how(wiki, { titles: title, prop: 'revisions|imageinfo', rvprop: 'content', rvslots: 'main', iiprop: 'extmetadata' })).query?.pages?.[0] as Page | undefined;
  if (!p || p.missing) throw new Error('its page has gone'); return readDetails(wiki, title, p.revisions?.[0]?.slots.main.content ?? '', p.imageinfo?.[0]?.extmetadata);
}
