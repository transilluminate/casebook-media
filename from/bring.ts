/**
 * pnpm bring: adds an item to items/.
 *   pnpm bring casebook <media folder> [--id name]
 *   pnpm bring clip-studio <clip folder> [--id name]
 *   pnpm bring physionet mitdb/233 995-1005 --id name --title "…" --alt "…"
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addItem } from '../format/store.ts';
import { fromCasebook } from './casebook.ts';
import { fromClipStudio } from './clip-studio.ts';
import { fromPhysioNet } from './physionet.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const { values: v, positionals: [site, what, span] } = parseArgs({ allowPositionals: true, options: { id: { type: 'string' }, title: { type: 'string' }, alt: { type: 'string' } } });
const range = /^([\d.]+)-([\d.]+)$/.exec(span ?? '');
try {
  if (site === 'casebook' && what) add(fromCasebook(path.resolve(what), v.id));
  else if (site === 'clip-studio' && what) add(fromClipStudio(path.resolve(what), v.id));
  else if (site === 'physionet' && what && range && v.id && v.title && v.alt) add(await fromPhysioNet(root, what, Number(range[1]), Number(range[2]), v.id, v.title, v.alt));
  else console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]!.replace(/^\/\*\*\n|^ \* ?/gm, ''));
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
function add({ item, files }: { item: Parameters<typeof addItem>[1]; files: Record<string, Uint8Array | string> }) { console.log(path.relative(process.cwd(), addItem(root, item, files))); }
