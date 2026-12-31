/** Where items come from: the server on this machine, or, in the demo page, the page itself and this browser. */
import embedded from 'virtual:items';
import { FOUND_BY, unpacked, packed, type Detected, type Found } from '../draw/anatomy.ts';
import type { ClipItem, ImageItem, Item, Signal, Tracks } from '../format/schema.ts';
import { upgrade } from '../format/upgrade.ts';
import type { Answer as Clips } from '../from/atlas.ts';
import type { Answer, Statement } from '../from/ptbxl.ts';
import type { Brought } from '../from/sources.ts';
import type { Place } from '../to/casebook.ts';
import type { Sent } from '../to/put.ts';

export const DEMO = embedded !== null;
const KEPT = 'casebook-media:items';
const kept = (): Record<string, Item> => { try { return JSON.parse(localStorage.getItem(KEPT) ?? '{}'); } catch { return {}; } };

export async function listItems(): Promise<Item[]> {
  if (embedded) { const mine = kept(); return embedded.items.map((i) => (mine[i.id] ? { ...i, marks: upgrade(mine[i.id]).json.marks, title: mine[i.id]!.title, alt: mine[i.id]!.alt, checked: mine[i.id]!.checked } as Item : i)); }
  return (await ask('/__items/list')).json();
}
export const fileUrl = (id: string, file: string) => (embedded ? embedded.files[`${id}/${file}`]! : `/__items/${id}/${file}`);
/** A data: address is unpacked here, not fetched: a strict page (such as one shared from claude.ai) blocks that. */
async function bytes(id: string, file: string): Promise<Uint8Array<ArrayBuffer>> {
  const url = fileUrl(id, file);
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return new Uint8Array(await (await ask(url)).arrayBuffer());
}
const json = async <T,>(id: string, file: string) => JSON.parse(new TextDecoder().decode(await bytes(id, file))) as T;
const once = new Map<string, Promise<unknown>>();
const keep = <T,>(key: string, get: () => Promise<T>) => { if (!once.has(key)) { const p = get(); p.catch(() => once.delete(key)); once.set(key, p); } return once.get(key) as Promise<T>; };
export const loadSignal = (i: Item) => keep(`${i.id}/s`, () => json<Signal>(i.id, i.media.file));
/** By its fingerprint as well, so a clip that's been redacted isn't shown from memory as it was. */
export const loadBytes = (i: Item) => keep(`${i.id}/b/${i.media.sha256}`, () => bytes(i.id, i.media.file));
export const loadTracks = (i: Item) => (i.kind === 'clip' && i.derived ? json<Tracks>(i.id, i.derived.tracks).catch(() => null) : Promise.resolve(null));

/** A still picture's address. It has the picture's fingerprint on the end, so one that's been redacted isn't shown from memory as it was. */
export const pictureUrl = (i: ImageItem) => (embedded ? fileUrl(i.id, i.media.file) : `${fileUrl(i.id, i.media.file)}?${i.media.sha256.slice(0, 12)}`);
const JSONS = { 'content-type': 'application/json', 'x-casebook-media': '1' };
/** What was found on it before, if anything was, and it's still the same picture. If it would be found better now, it counts as not yet looked at. */
export async function loadDetected(i: Item): Promise<{ looks: string[]; guess: string; found: Found[] } | null> {
  if (embedded || i.kind !== 'image') return null; const d = await (await ask(fileUrl(i.id, 'detected.json'))).json() as Detected | null;
  return d?.for === i.media.sha256 ? { ...d, looks: d.model === FOUND_BY ? d.looks : [], found: d.found.map(({ map, ...f }) => ({ ...f, ...(map && { map: unpacked(map) }) })) } : null;
}
export async function keepDetected(i: Item, d: { looks: string[]; guess: string; found: Found[] }, model: string) {
  const whole: Detected = { model, for: i.media.sha256, ...d, found: d.found.map(({ map, ...f }) => ({ ...f, ...(map && { map: packed(map) }) })) };
  await ask(fileUrl(i.id, 'detected.json'), { method: 'PUT', headers: JSONS, body: JSON.stringify(whole) });
}
/** Puts a redacted picture in place of the one there was. Nothing keeps the old one. */
export const redactPicture = async (id: string, picture: string): Promise<ImageItem['media']> => (await ask(`/__items/${id}`, { method: 'POST', headers: JSONS, body: JSON.stringify({ picture }) })).json();

/** The same for a clip. It answers with the item as it now is, whose frames are no longer kept anywhere else. */
export const redactClip = async (id: string, picture: string): Promise<ClipItem> => (await ask(`/__items/${id}`, { method: 'POST', headers: JSONS, body: JSON.stringify({ picture }) })).json();

/** Adds a picture someone has copied in. */
export const addPicture = async (about: Brought, picture: string): Promise<Item> => (await ask('/__items/new', { method: 'POST', headers: { 'content-type': 'application/json', 'x-casebook-media': '1' }, body: JSON.stringify({ about, picture }) })).json();

// ---- ECGs to choose from
export const ecgStatements = async (): Promise<Statement[]> => (await ask('/__ecg/statements')).json();
export const ecgAnswer = async (q: URLSearchParams): Promise<Answer> => (await ask(`/__ecg/search?${q}`)).json();
export const ecgSignal = (id: number) => keep(`ecg ${id}`, async (): Promise<Signal> => (await ask(`/__ecg/record/${id}`)).json());
export const addEcg = async (id: number): Promise<Item> => (await ask(`/__ecg/add/${id}`, { method: 'POST', headers: { 'x-casebook-media': '1' } })).json();

// ---- Clips to choose from
export const clipAnswer = async (topic: string, words: string, from: number): Promise<Clips> => (await ask(`/__clip/search?${new URLSearchParams({ topic, words, from: String(from) })}`)).json();
export const clipBytes = async (id: string) => new Uint8Array(await (await ask(`/__clip/gif/${id}`)).arrayBuffer());
export const addClip = async (id: string, author: string): Promise<Item> => (await ask(`/__clip/add/${id}`, { method: 'POST', headers: JSONS, body: JSON.stringify({ author }) })).json();

/** What Casebook has of what's here, by its id here. Null if there's no Casebook on this computer. */
export const casebookPlaces = async (): Promise<Record<string, Place> | null> => (embedded ? null : (await ask('/__items/casebook')).json());
/** Puts it there, or puts it there again. */
export const putInCasebook = async (id: string, sent: Sent): Promise<Place> => (await ask('/__items/casebook', { method: 'POST', headers: JSONS, body: JSON.stringify({ id, ...sent }) })).json();
/** How a case shows it. */
export const tagOf = (item: Item, place: Place) => `# ${item.kind === 'signal' ? 'ecg' : 'image'}: ${place.id}`;
/** Gone for good, marks and all. */
export const deleteItem = async (id: string): Promise<void> => { await ask(`/__items/${id}`, { method: 'DELETE', headers: { 'x-casebook-media': '1' } }); };

/** Keeps an item's marks and words. Returns what was kept, or throws what's wrong, in words. */
export async function saveItem(item: Item, tracks: Omit<Tracks, 'for'> | null): Promise<void> {
  if (embedded) {
    try { localStorage.setItem(KEPT, JSON.stringify({ ...kept(), [item.id]: item })); } catch { throw new Error('this browser won’t let the page remember anything. Use “Copy the marks” instead'); }
    return;
  }
  await ask(`/__items/${item.id}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-casebook-media': '1' }, body: JSON.stringify({ item, tracks }) });
}
async function ask(url: string, o?: RequestInit) {
  const r = await fetch(url, o);
  if (!r.ok) throw new Error((await r.json().catch(() => ({ error: `it answered ${r.status}` }))).error);
  return r;
}
