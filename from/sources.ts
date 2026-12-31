/**
 * Places a picture can come from by hand, how to know one from its address, the licences each gives, and the credit
 * each asks for. No fetching here: commons.ts looks for open copies.
 */
import { LICENCES, type Licence } from '../format/licences.ts';
import type { Item } from '../format/schema.ts';

export interface Site { id: string; name: string; host: string | null; licences: Licence[]; /** What its own reference is called, if its credit needs one. */ ref?: { label: string; pattern: RegExp }; credit: (s: { author: string; url?: string | undefined; ref?: string | undefined }) => Item['credit'] }
export const SITES: Site[] = [
  {
    id: 'radiopaedia', name: 'Radiopaedia', host: 'radiopaedia.org', licences: ['CC BY-NC-SA 3.0'],
    ref: { label: 'rID', pattern: /^\d{1,8}$/ },
    credit: ({ author, ref }) => [{ text: 'Image from a ' }, { text: 'Radiopaedia.org', url: 'https://radiopaedia.org/?lang=gb' }, { text: ` case, courtesy of ${author}. ` }, { text: `rID: ${ref}`, url: `https://radiopaedia.org/cases/${ref}?lang=gb` }],
  },
  { id: 'wikimedia-commons', name: 'Wikimedia Commons', host: 'commons.wikimedia.org', licences: ['CC0 1.0', 'CC BY 2.0', 'CC BY 3.0', 'CC BY 4.0', 'CC BY-SA 3.0', 'CC BY-SA 4.0'], credit: ({ author, url }) => [{ text: `${author}, via ` }, { text: 'Wikimedia Commons', url: url! }] },
  { id: 'nc-commons', name: 'NC Commons', host: 'nccommons.org', licences: ['CC BY-NC-SA 3.0', 'CC BY-NC-SA 4.0', 'CC BY-NC 4.0', 'CC0 1.0', 'CC BY 2.0', 'CC BY 3.0', 'CC BY 4.0', 'CC BY-SA 3.0', 'CC BY-SA 4.0'], credit: ({ author, url }) => [{ text: `${author}, via ` }, { text: 'NC Commons', url: url! }] },
  { id: 'pocus-atlas', name: 'The POCUS Atlas', host: 'thepocusatlas.com', licences: ['CC BY-NC 4.0'], credit: ({ author, url }) => [{ text: 'Image', url: url! }, { text: ` by ${author}, ` }, { text: 'The POCUS Atlas', url: 'https://www.thepocusatlas.com/' }] },
  { id: 'elsewhere', name: 'Other', host: null, licences: Object.keys(LICENCES) as Licence[], credit: ({ author, url }) => [{ text: 'Image', url: url! }, { text: ` by ${author}` }] },
  { id: 'own', name: 'My own', host: null, licences: Object.keys(LICENCES) as Licence[], credit: ({ author }) => [{ text: `Image by ${author}` }] },
];
export const siteOf = (address: string): Site | null => {
  let host: string;
  try { const u = new URL(address); if (u.protocol !== 'https:' && u.protocol !== 'http:') return null; host = u.hostname.replace(/^(www|images)\./, ''); } catch { return null; }
  return SITES.find((s) => s.host === host) ?? SITES.find((s) => s.id === 'elsewhere')!;
};
/** An address worth keeping: without what was searched for, or who sent it. A site we don't know may need its query to find the page. */
export const plainUrl = (address: string) => {
  const u = new URL(address), known = siteOf(address)?.host; u.hash = ''; u.username = ''; u.password = ''; u.protocol = 'https:';
  if (known) u.search = ''; else for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|ref)$/.test(k)) u.searchParams.delete(k);
  return u.href;
};

/** Width and height from a PNG's or JPEG's own header; null if it's neither. From Casebook. */
export function pictureSize(b: Uint8Array): { type: 'png' | 'jpg'; width: number; height: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return { type: 'png', width: v.getUint32(16), height: v.getUint32(20) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; i += 2 + v.getUint16(i + 2)) {
    if (b[i] !== 0xff) return null;
    // Start of frame, not the tables that share its range.
    if (b[i + 1]! >= 0xc0 && b[i + 1]! <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1]!)) return { type: 'jpg', width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
  }
  return null;
}

export interface Brought { site: string; url: string; ref: string; author: string; licence: Licence; title: string; alt: string; /** What the source says it shows, for whoever is choosing. */ says?: string; /** The page of the copy, if it isn't the original that was fetched. */ copy?: string | undefined }
export const kebab = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 6).join('-');
/** What's wrong with each field that stops it being kept. */
export function missing(b: Brought): Partial<Record<'url' | 'site' | 'author' | 'ref' | 'licence' | 'title' | 'alt', string>> {
  const s = SITES.find((x) => x.id === b.site), empty = (v: string) => (v.trim() ? undefined : 'Required');
  const all = { url: s?.id === 'own' ? undefined : (empty(b.url) ?? (!siteOf(b.url) ? 'Not a web address' : s && siteOf(b.url)!.id !== s.id ? (s.host ? `Not a ${s.name} address` : `That’s ${siteOf(b.url)!.name}: change the source`) : undefined)), site: s ? undefined : 'Required', author: empty(b.author), ref: s?.ref && (empty(b.ref) ?? (s.ref.pattern.test(b.ref.trim()) ? undefined : 'Numbers only')), licence: !s || s.licences.includes(b.licence) ? undefined : 'Not one this source gives', title: empty(b.title), alt: empty(b.alt) };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}
export function broughtItem(b: Brought, picture: { file: string; sha256: string; width: number; height: number }, id: string, saved: string): Item {
  const s = SITES.find((x) => x.id === b.site)!, url = s.id === 'own' ? undefined : plainUrl(b.url), ref = s.ref ? b.ref.trim() : undefined, author = b.author.trim();
  return { format: 2, kind: 'image', id, title: b.title.trim(), alt: b.alt.trim(), source: { site: s.id, author, saved, ...(ref && { ref }), ...(url && { url }), ...(b.copy && { copy: b.copy }), ...(b.says?.trim() && { says: b.says.trim() }) }, licence: b.licence, credit: s.credit({ author, url, ref }), checked: null, media: picture, marks: [] };
}
