/** What Casebook has of ours, and which of its cases show it: read from its folder on this computer. */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import type { Item } from '../format/schema.ts';
import { sha256 } from '../format/store.ts';

/** Where Casebook has an item: its name and folder there, and the titles of the cases that show it. */
export interface Place { id: string; folder: string; cases: string[]; /** Whether it's as it is here now, or was when it was put there. Otherwise its words and marks were written there. */ is: 'same' | 'older' | 'its own' }
/** A fingerprint of all that Casebook is given. */
export const versionOf = (i: Item) => sha256(JSON.stringify([i.title, i.alt, i.media.sha256, i.kind === 'signal' ? null : i.view ?? null, i.marks, i.source.author, i.source.url, i.licence, i.checked])).slice(0, 12);

/** Casebook's folder: beside this one, unless CASEBOOK says otherwise. Null if it isn't on this computer. */
export const casebookAt = (root: string, said = process.env.CASEBOOK): string | null => { const dir = path.resolve(root, said ?? '../casebook'); return fs.existsSync(path.join(dir, 'content/media')) ? dir : null; };

const folders = (d: string) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)) : []);
/** One that's half written says nothing, rather than stopping everything else. */
const yaml = (at: string): any => { try { return parse(fs.readFileSync(at, 'utf8')) ?? {}; } catch { return {}; } };
/** Which cases show each picture, clip or ECG, by its name in Casebook. */
function shownIn(casebook: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(), at = path.join(casebook, 'content/cases');
  for (const f of fs.existsSync(at) ? fs.globSync('**/*.ink', { cwd: at }) : []) {
    const about = path.join(at, path.dirname(f), 'case.yaml'), title = String(yaml(about).title ?? path.dirname(f));
    for (const [, id] of fs.readFileSync(path.join(at, f), 'utf8').matchAll(/#\s*(?:image|spot|clip|ecg|monitor):\s*([a-z0-9-]+)/g)) out.set(id!, (out.get(id!) ?? new Set()).add(title));
  }
  return out;
}
/** Each item Casebook has, by its id here. It's the same one if it was put there from here, or is of the same file or the same ECG. */
export function inCasebook(casebook: string, items: Item[]): Record<string, Place> {
  const cases = shownIn(casebook), out: Record<string, Place> = {}, media = folders(path.join(casebook, 'content/media')).flatMap(folders).map((d) => ({ d, id: path.basename(d), about: yaml(path.join(d, 'media.yaml')) }));
  for (const i of items) {
    const m = media.find((x) => x.about.item === i.id) ?? media.find((x) => !x.about.item && (x.about.sha256 === i.media.sha256 || (i.source.site === 'ptb-xl' && x.about.source?.site === 'ptb-xl' && String(x.about.source.record) === i.source.ref)));
    if (m) out[i.id] = { id: m.id, folder: path.relative(casebook, m.d), cases: [...(cases.get(m.id) ?? [])].sort(), is: m.about.item !== i.id ? 'its own' : m.about.version === versionOf(i) ? 'same' : 'older' };
  }
  return out;
}
