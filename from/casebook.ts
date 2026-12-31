/** Brings in an image or ECG from a Casebook media folder (media.yaml and its file). */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { sha256 } from '../format/store.ts';
import type { Item, Signal } from '../format/schema.ts';
import { fromLayers } from '../format/upgrade.ts';

const PTBXL = 'https://physionet.org/content/ptb-xl/1.0.3/';
export function fromCasebook(dir: string, id = path.basename(dir)): { item: Item; files: Record<string, Buffer> } {
  const text = fs.readFileSync(path.join(dir, 'media.yaml'), 'utf8'), m = parse(text), bytes = fs.readFileSync(path.join(dir, m.file));
  if (sha256(bytes) !== m.sha256) throw new Error(`${m.file} isn't the file its marks were drawn on.`);
  const saved = String(m.source.saved), about = { format: 2 as const, id, title: m.title, alt: m.alt, licence: m.licence, checked: null };
  const marks = (shapes: (mark: any) => unknown[]): any => fromLayers(m.layers.map((l: any) => ({ id: l.id, label: l.label, marks: l.marks.map((k: any) => ({ id: k.id, label: k.label, describe: k.describe, shapes: shapes(k) })) }))).marks;
  if (m.source.site === 'ptb-xl') {
    const s = JSON.parse(bytes.toString()) as Signal, leads = Object.keys(s.leads), n = m.source.record as number;
    // What PTB-XL said of it is in the file's opening comment.
    const says = [...text.matchAll(/^# (PTB-XL says: .*|Its report, as written: .*)$/gm)].map((x) => x[1]).join(' ');
    return {
      item: {
        ...about, kind: 'signal',
        source: { site: 'ptb-xl', ref: String(n), url: PTBXL, author: 'Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T', saved, ...(says && { says }) },
        credit: [{ text: `ECG ${n} from ` }, { text: 'PTB-XL', url: PTBXL }, { text: ' (Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T), PhysioNet' }],
        media: { file: 'signal.json', sha256: m.sha256, rate: s.rate, seconds: Math.min(...leads.map((l) => s.leads[l]!.length)) / s.rate, leads },
        marks: marks((k) => [
          ...(k.box ? [k.box] : k.boxes ?? []).map((b: any) => ({ shape: 'box', lead: k.lead, ...b })),
          ...(k.arrows ?? []).map((a: any) => ({ shape: 'arrow', lead: k.lead, ...a })),
          ...(k.beats ? [{ shape: 'beats', lead: k.lead, ...k.beats }] : []),
        ]),
      },
      files: { 'signal.json': bytes },
    };
  }
  if (m.source.site !== 'radiopaedia') throw new Error(`Doesn't yet know how to credit ${m.source.site}.`);
  return {
    item: {
      ...about, kind: 'image',
      source: { site: 'radiopaedia', ref: String(m.source.rid), url: m.source.url, author: m.source.author, saved },
      credit: [{ text: 'Image from a ' }, { text: 'Radiopaedia.org', url: 'https://radiopaedia.org/?lang=gb' }, { text: ` case, courtesy of ${m.source.author}. ` }, { text: `rID: ${m.source.rid}`, url: `https://radiopaedia.org/cases/${m.source.rid}?lang=gb` }],
      media: { file: m.file, sha256: m.sha256, ...pngSize(bytes) },
      marks: marks((k) => [k.point ? { shape: 'point', at: k.point } : k.ellipse ? { shape: 'ellipse', ...k.ellipse } : k.line ? { shape: 'line', points: k.line } : { shape: 'area', points: k.polygon }]),
    },
    files: { [m.file]: bytes },
  };
}
const pngSize = (b: Buffer) => { if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('Only PNG images so far.'); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; };
