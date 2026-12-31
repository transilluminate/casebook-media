/** Brings in an image or ECG from a Casebook media folder (media.yaml and its file). */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { sha256 } from '../format/store.ts';
import type { Item, Signal } from '../format/schema.ts';
import { fromLayers } from '../format/upgrade.ts';
import { pictureSize } from './sources.ts';

const PTBXL = 'https://physionet.org/content/ptb-xl/1.0.3/';
export function fromCasebook(dir: string, id = path.basename(dir)): { item: Item; files: Record<string, Buffer> } {
  const text = fs.readFileSync(path.join(dir, 'media.yaml'), 'utf8'), m = parse(text), bytes = fs.readFileSync(path.join(dir, m.file));
  if (sha256(bytes) !== m.sha256) throw new Error(`${m.file} isn't the file its marks were drawn on.`);
  const saved = String(m.source.saved), about = { format: 2 as const, id, title: m.title, alt: m.alt, licence: m.licence, checked: null };
  const marks = (shapes: (mark: any) => unknown[]): any => fromLayers(m.layers.map((l: any) => ({ id: l.id, label: l.label, marks: l.marks.map((k: any) => ({ id: k.id, label: k.label, describe: k.describe, shapes: shapes(k) })) }))).marks;
  // What the paper says of the patient is in the file's opening comment.
  const { source: s } = m, figure = () => {
    const says = [...text.matchAll(/^# (?!UNREVIEWED DRAFT|From Casebook Media\.|Marks checked by)(.*)$/gm)].map((x) => x[1]).join(' '), url = `https://doi.org/${s.doi}`;
    return { source: { site: 'figure', ref: s.doi, url, author: s.by, saved, ...(says && { says }), figure: { paper: s.paper, journal: s.journal, which: s.figure } }, credit: [{ text: `${s.by}. ` }, { text: s.paper, url }, { text: `. ${s.journal}. ${s.figure}${m.file === 'ecg.json' ? ', traced from the print' : ''}` }] };
  };
  if (m.file === 'ecg.json') {
    const signal = JSON.parse(bytes.toString()) as Signal, leads = Object.keys(signal.leads), n = s.record as number;
    // What PTB-XL said of it is in the file's opening comment.
    const says = [...text.matchAll(/^# (PTB-XL says: .*|Its report, as written: .*)$/gm)].map((x) => x[1]).join(' '), list = <T,>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
    return {
      item: {
        ...about, kind: 'signal',
        ...(s.site === 'figure' ? figure() : {
          source: { site: 'ptb-xl', ref: String(n), url: PTBXL, author: 'Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T', saved, ...(says && { says }) },
          credit: [{ text: `ECG ${n} from ` }, { text: 'PTB-XL', url: PTBXL }, { text: ' (Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T), PhysioNet' }],
        }),
        media: { file: 'signal.json', sha256: m.sha256, rate: signal.rate, seconds: Math.min(...leads.map((l) => signal.leads[l]!.length)) / signal.rate, leads },
        marks: marks((k) => [
          ...list(k.box ?? k.boxes).map((b: any) => ({ shape: 'box', lead: k.lead, ...b })),
          ...list(k.arrows).map(({ label, ...a }: any) => ({ shape: 'arrow', lead: k.lead, ...a, ...(label && { text: label }) })),
          ...list(k.beats).map(({ label, ...b }: any) => ({ shape: 'beats', lead: k.lead, ...b, ...(label && { text: label }) })),
        ]),
      },
      files: { 'signal.json': bytes },
    };
  }
  const size = pictureSize(bytes); if (!size) throw new Error('Only PNG and JPEG pictures so far.');
  const picture = {
    ...about, kind: 'image' as const, media: { file: m.file, sha256: m.sha256, width: size.width, height: size.height },
    marks: marks((k) => [k.point ? { shape: 'point', at: k.point } : k.ellipse ? { shape: 'ellipse', ...k.ellipse } : k.line ? { shape: 'line', points: k.line } : { shape: 'area', points: k.polygon }]),
  }, files = { [m.file]: bytes };
  if (s.site === 'figure') return { item: { ...picture, ...figure() }, files };
  if (s.site !== 'radiopaedia') throw new Error(`Doesn't yet know how to credit ${s.site}.`);
  return {
    item: {
      ...picture,
      source: { site: 'radiopaedia', ref: String(s.rid), url: s.url, author: s.author, saved },
      credit: [{ text: 'Image from a ' }, { text: 'Radiopaedia.org', url: 'https://radiopaedia.org/?lang=gb' }, { text: ` case, courtesy of ${s.author}. ` }, { text: `rID: ${s.rid}`, url: `https://radiopaedia.org/cases/${s.rid}?lang=gb` }],
    },
    files,
  };
}
