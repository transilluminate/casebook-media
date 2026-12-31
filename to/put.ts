/**
 * Puts an item in Casebook: a folder in its content/media/, as its cases show pictures from. The page has already made
 * the picture the size it's shown at, and drawn the marks (app/bake.ts); this writes the words beside them.
 * Putting one there again writes it all afresh, except for the question a case asks about it (spot:), which is Casebook's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Document, isMap, isScalar, isSeq, parseDocument, visit, type YAMLMap } from 'yaml';
import { printed } from '../draw/signal.ts';
import type { Item, SignalItem, SignalShape } from '../format/schema.ts';
import { labelsOf } from '../format/tree.ts';
import { sha256 } from '../format/store.ts';
import { inCasebook, versionOf, type Place } from './casebook.ts';
import { ecgLayers, wordsOf, type Drawing } from './learners.ts';

/** What the page sends: the marks drawn, and the picture if it isn't to be used just as it is. An ECG needs neither. */
export interface Sent { drawing?: Drawing; picture?: { type: 'png' | 'jpg' | 'webp'; data: string } }

/** Whether Casebook's copy is new enough to read these. */
const reads = (casebook: string) => fs.existsSync(path.join(casebook, 'scripts/lib/drawn.ts'));
const DRAFT = ' UNREVIEWED DRAFT: not checked by a clinician. Not for clinical use.', FROM = ' From Casebook Media. Change its words and marks there, then update it: only spot: is kept from here.';

export function putIn(casebook: string, item: Item, dir: string, sent: Sent): Place {
  if (!reads(casebook)) throw new Error('your copy of Casebook is too old to show these. Update it first');
  const had = inCasebook(casebook, [item])[item.id], id = had?.id ?? nameIn(casebook, item.id), folder = had?.folder ?? `content/media/${item.kind === 'signal' ? 'ecg' : item.kind === 'clip' ? 'clips' : 'images'}/${id}`;
  const to = path.join(casebook, folder), at = path.join(to, 'media.yaml'), was = had && fs.existsSync(at) ? parseDocument(fs.readFileSync(at, 'utf8')) : null, spot = was?.get('spot', true) as YAMLMap | undefined;
  const files: Record<string, Uint8Array | string> = {}, asIs = () => fs.readFileSync(path.join(dir, item.media.file)); let layers, file: string;
  if (item.kind === 'signal') { file = 'ecg.json'; files[file] = asIs(); layers = ecgLayers(item).layers; if (item.source.figure) offPrint(item); }
  else {
    if (!sent.drawing || (item.kind === 'clip' && !sent.picture)) throw new Error('the page didn’t send the picture'); layers = wordsOf(item);
    file = sent.picture ? `${item.kind}.${sent.picture.type}` : item.media.file; files[file] = sent.picture ? Buffer.from(sent.picture.data, 'base64') : asIs(); files['drawn.json'] = JSON.stringify(sent.drawing);
    const asked = isMap(spot) ? spot.get('find') : null, marked = new Set(layers.flatMap((l) => l.marks.map((m) => m.id))), gone = isSeq(asked) ? asked.items.map((x) => String(isScalar(x) ? x.value : x)).filter((x) => !marked.has(x)) : [];
    if (gone.length) throw new Error(`a case asks learners to find ${gone.map((g) => `“${labelIn(was!, g)}”`).join(' and ')}, and there’s no such mark here now`);
  }
  const { source: s } = item, doc = new Document({
    item: item.id, version: versionOf(item), title: item.title, alt: item.alt, file, sha256: sha256(files[file]!), ...(files['drawn.json'] && { drawn: 'drawn.json' }),
    source: s.figure ? { site: 'figure', by: s.author, paper: s.figure.paper, journal: s.figure.journal, doi: s.ref, figure: s.figure.which, saved: s.saved } : item.kind === 'signal' ? { site: s.site, record: Number(s.ref), saved: s.saved } : { site: s.site, url: s.url, author: s.author, ...(s.site === 'radiopaedia' && { rid: Number(s.ref) }), saved: s.saved }, licence: item.licence, layers,
  });
  if (spot) doc.set('spot', spot); doc.commentBefore = item.checked ? ` Marks checked by ${item.checked.by}, ${item.checked.on}.\n${FROM}` : `${DRAFT}\n${FROM}`;
  visit(doc, { Map(key, m) { if (key !== null && m !== spot && m.items.every((p) => isScalar(p.value) ? typeof p.value.value !== 'string' || p.value.value.length < 6 : isSeq(p.value) && p.value.items.every((x) => isScalar(x)))) m.flow = true; }, Seq(_, q) { if (q.items.length && q.items.every((x) => isScalar(x) && typeof x.value === 'number')) q.flow = true; } });
  // The words last: a folder without them is only an unfinished one.
  fs.mkdirSync(to, { recursive: true }); for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(to, f), b); fs.writeFileSync(at, doc.toString({ lineWidth: 0, flowCollectionPadding: false }));
  const old = was?.get('file'); if (typeof old === 'string' && /^[\w-]+(\.[\w-]+)+$/.test(old) && !files[old]) fs.rmSync(path.join(to, old), { force: true });
  return inCasebook(casebook, [item])[item.id]!;
}
/** An ECG traced from a print has nothing in a lead but where it was printed, so a mark anywhere else would be on nothing. */
function offPrint(item: SignalItem) {
  for (const l of labelsOf(item)) for (const s of l.shapes as SignalShape[]) {
    const [a, b] = s.shape === 'arrow' ? [s.at, s.at] : [s.from, s.to], [from, to] = printed(s.lead, item.media.seconds);
    if (b < from || a >= to) throw new Error(`“${l.label.trim()}” is on ${s.lead} at ${a} s, and the print only shows ${s.lead} from ${from} to ${to} s`);
  }
}
/** Every picture, clip and ECG in Casebook has a name of its own, whatever folder it's in. */
function nameIn(casebook: string, id: string) { const taken = new Set(fs.globSync('*/*', { cwd: path.join(casebook, 'content/media') }).map((p) => path.basename(p))); let name = id; for (let n = 2; taken.has(name); n++) name = `${id}-${n}`; return name; }
const labelIn = (was: Document, id: string): string => { const y = was.toJS() as { layers?: { marks?: { id: string; label: string }[] }[] }; return y.layers?.flatMap((l) => l.marks ?? []).find((m) => m.id === id)?.label ?? id; };
