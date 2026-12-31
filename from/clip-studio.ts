/** Brings in a clip saved by the clip studio (uss-sim/clips/<id>/). */
import fs from 'node:fs';
import path from 'node:path';
import { outlinesOf, sha256 } from '../format/store.ts';
import type { ClipItem, Tracks } from '../format/schema.ts';
import { fromLayers } from '../format/upgrade.ts';

const SITES: Record<string, { name: string; url: string }> = { 'pocus-atlas': { name: 'The POCUS Atlas', url: 'https://www.thepocusatlas.com/' } };
export function fromClipStudio(dir: string, id = path.basename(dir)): { item: ClipItem; files: Record<string, Buffer | string> } {
  const rd = (f: string) => fs.readFileSync(path.join(dir, f)), c = JSON.parse(rd('clip.json').toString()), t = JSON.parse(rd('tracks.json').toString()), bytes = rd(c.file);
  const site = SITES[c.source.site]; if (!site) throw new Error(`Doesn't yet know how to credit ${c.source.site}.`);
  const item: ClipItem = {
    format: 2, kind: 'clip', id, title: c.title, alt: c.alt,
    source: { site: c.source.site, url: c.source.url, author: c.source.author, saved: c.source.saved },
    licence: c.licence,
    credit: [{ text: 'Clip', url: c.source.url }, { text: ` by ${c.source.author}, ` }, { text: site.name, url: site.url }],
    checked: null,
    media: { file: c.file, sha256: sha256(bytes), width: c.size[0], height: c.size[1], frames: t.sheet.frames, fps: t.sheet.fps },
    view: { crop: c.crop, covers: c.covers, ...(c.cm && { cm: c.cm }) },
    derived: { sheet: { file: 'frames.webp', w: t.sheet.w, h: t.sheet.h, cols: t.sheet.cols }, tracks: 'tracks.json' },
    marks: fromLayers([{ id: 'anatomy', label: 'Anatomy', marks: c.marks.map((m: any) => ({ id: m.id, label: m.label, describe: m.describe, tissue: m.kind, shapes: [{ shape: 'outline', closed: m.closed, moves: m.moves, keys: m.keys, ...(m.hidden?.length && { hidden: m.hidden }) }] })) }]).marks as ClipItem['marks'],
  };
  const tracks: Tracks = { for: outlinesOf(item), paths: Object.fromEntries(c.marks.map((m: any, i: number) => [m.id, t.tracks[i]])) };
  return { item, files: { [c.file]: bytes, 'frames.webp': rd('frames.webp'), 'tracks.json': JSON.stringify(tracks) } };
}
