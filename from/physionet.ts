/** Brings in a stretch of a PhysioNet recording: rhythm strips, for the VF, VT and PVCs that PTB-XL hasn't got. */
import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from '../format/store.ts';
import type { Signal, SignalItem } from '../format/schema.ts';
import { readHeader, readNotes, readSamples } from './wfdb.ts';

/** All open access under ODC-By 1.0, as each set's page says. The credit is what PhysioNet asks for: the set, its authors, PhysioNet. */
export const SETS = {
  mitdb: { name: 'MIT-BIH Arrhythmia Database', author: 'Moody GB, Mark RG' },
  vfdb: { name: 'MIT-BIH Malignant Ventricular Ectopy Database', author: 'Greenwald SD' },
  cudb: { name: 'CU Ventricular Tachyarrhythmia Database', author: 'Nolle FM, Badura FK, Catlett JM, Bowser RW, Sketch MH' },
} as const;

async function get(url: string, cache: string) {
  if (!fs.existsSync(cache)) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`PhysioNet answered ${r.status} for ${url}`);
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(cache);
}

export async function fromPhysioNet(root: string, ref: string, from: number, to: number, id: string, title: string, alt: string): Promise<{ item: SignalItem; files: Record<string, string> }> {
  const m = /^(\w+)\/(\w+)$/.exec(ref), key = m?.[1] as keyof typeof SETS, set = SETS[key];
  if (!m || !set) throw new Error(`Give a recording like mitdb/233, from ${Object.keys(SETS).join(', ')}.`);
  const [hea, dat, atr] = await Promise.all(['hea', 'dat', 'atr'].map((e) => get(`https://physionet.org/files/${key}/1.0.0/${m[2]}.${e}`, path.join(root, '.cache/physionet', key, `${m[2]}.${e}`))));
  const h = readHeader(hea!.toString()), s = readSamples(h, dat!, from, to);
  const signal: Signal = { rate: h.rate, leads: Object.fromEntries(h.signals.map((x, i) => [x.name, s[i]!])) }, text = JSON.stringify(signal);
  const notes = readNotes(atr!, h.rate).filter((n) => n.at >= from && n.at <= to), url = `https://physionet.org/content/${key}/1.0.0/`;
  const says = notes.filter((n) => n.code !== 'N').map((n) => `${n.text || n.code} at ${(n.at - from).toFixed(2)} s`).join(', ');
  return {
    item: {
      format: 2, kind: 'signal', id, title, alt,
      source: { site: 'physionet', ref: `${ref} ${from}-${to}`, url, author: set.author, saved: new Date().toISOString().slice(0, 10), ...(says && { says: `Its notes: ${says}` }) },
      licence: 'ODC-By 1.0',
      credit: [{ text: `Recording ${m[2]} from the ` }, { text: set.name, url }, { text: ` (${set.author}), PhysioNet` }],
      checked: null,
      media: { file: 'signal.json', sha256: sha256(text), rate: h.rate, seconds: s[0]!.length / h.rate, leads: h.signals.map((x) => x.name) },
      marks: [],
    },
    files: { 'signal.json': text },
  };
}
