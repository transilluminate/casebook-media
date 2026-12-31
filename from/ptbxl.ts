/**
 * PTB-XL (PhysioNet): 21,799 ten-second 12-lead ECGs, CC BY 4.0, to find one to mark up. From Casebook's picker. What is
 * fetched is kept in .cache/ptb-xl: the index once (7 MB), the machine's measurements once (89 MB, boiled down to 1 MB),
 * and each ECG the first time it's looked at. PhysioNet doesn't let a web page fetch these, so the local server does.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Signal, SignalItem } from '../format/schema.ts';
import { sha256 } from '../format/store.ts';
import { readHeader, readSamples } from './wfdb.ts';

const FILES = 'https://physionet.org/files/ptb-xl/1.0.3/', PLUS = 'https://physionet.org/files/ptb-xl-plus/1.0.1/features/12sl_features.csv', PAGE = 40;
export const MEASURES = { rate: 'HR_Ventr_Global', pr: 'PR_Int_Global', qrs: 'QRS_Dur_Global', qt: 'QT_Int_Global', qtc: 'QT_IntBazett_Global' } as const;
export type Measure = keyof typeof MEASURES;
export type Measures = Record<Measure, number | null>;
/** Notes on a poor trace. Extra beats and pacemakers are noted too, but those are findings. */
const NOISE = ['baseline_drift', 'static_noise', 'burst_noise', 'electrodes_problems'];
export interface Statement { code: string; name: string; kind: 'rhythm' | 'diagnosis' | 'shape'; count: number }
/** One ECG. says: each statement and how likely, 0 where that isn't given, as for rhythms. age: 300 means 90 or over. */
export interface Ecg { id: number; age: number | null; sex: 'F' | 'M' | null; says: Record<string, number>; human: boolean; noisy: boolean; file: string; report: string }
export interface Asked { code: string; human: boolean; certain: boolean; clean: boolean; ranges: Partial<Record<Measure, [number | null, number | null]>>; from: number }
/** As the page gets it. here: what it's called in this library, if it's in it. */
export type Shown = Omit<Ecg, 'file'> & { measures: Measures | null; here: string | null };
export interface Answer { total: number; ecgs: Shown[] }

/** CSV rows: commas, and double quotes round fields that hold them. */
export function rowsOf(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false;
  const end = () => { row.push(field); field = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; }
    else if (c === '"') quoted = true; else if (c === ',') end(); else if (c === '\n') { end(); rows.push(row); row = []; } else if (c !== '\r') field += c;
  }
  if (field || row.length) { end(); rows.push(row); }
  const [head, ...rest] = rows; return rest.filter((r) => r.length > 1).map((r) => Object.fromEntries(head!.map((h, i) => [h.replace(/^\uFEFF/, ''), r[i] ?? ''])));
}
export const readIndex = (text: string): Ecg[] => rowsOf(text).map((r) => ({
  // It codes sex as 0 male, 1 female.
  id: Number(r['ecg_id']), age: r['age'] ? Number(r['age']) : null, sex: r['sex'] === '1' ? 'F' : r['sex'] === '0' ? 'M' : null,
  says: Object.fromEntries([...r['scp_codes']!.matchAll(/'([^']+)':\s*([0-9.]+)/g)].map((m) => [m[1]!, Number(m[2])])),
  human: r['validated_by_human'] === 'True', noisy: NOISE.some((q) => r[q]!.trim()), file: r['filename_hr']!, report: r['report']!.trim(),
}));
/** What matches, plainest first: a clear example of one thing before a mixture. */
export function search(ecgs: Ecg[], rhythms: Set<string>, a: Omit<Asked, 'from'>, measures: Map<number, Measures> | null): Ecg[] {
  const ranges = Object.entries(a.ranges) as [Measure, [number | null, number | null]][], n = (e: Ecg) => Object.keys(e.says).length;
  return ecgs.filter((e) => {
    if ((a.human && !e.human) || (a.clean && e.noisy)) return false;
    for (const [k, [lo, hi]] of ranges) { const v = measures?.get(e.id)?.[k] ?? null; if (v === null || (lo !== null && v < lo) || (hi !== null && v > hi)) return false; }
    if (!a.code) return true; const sure = e.says[a.code]; return sure !== undefined && (!a.certain || sure === 100 || rhythms.has(a.code));
  }).sort((x, y) => n(x) - n(y) || x.id - y.id);
}

export class PtbXl {
  private dir: string; private index: Promise<{ ecgs: Ecg[]; statements: Statement[] }> | null = null; private measuring: Promise<Map<number, Measures>> | null = null; private measures: Map<number, Measures> | null = null;
  constructor(dir: string) { this.dir = dir; }
  private async fetched(url: string) { const r = await fetch(url).catch(() => null); if (!r) throw new Error('There’s no connection to PhysioNet'); if (!r.ok) throw new Error(`PhysioNet answered ${r.status}. Try again in a minute`); return Buffer.from(await r.arrayBuffer()); }
  /** Written beside it, then swapped in, so half a file can't be mistaken for one. */
  private keep(at: string, data: Buffer | string) { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(`${at}.part`, data); fs.renameSync(`${at}.part`, at); }
  private async file(name: string) { const at = path.join(this.dir, name); if (!fs.existsSync(at)) this.keep(at, await this.fetched(FILES + name)); return fs.readFileSync(at); }
  all() {
    return (this.index ??= Promise.all([this.file('ptbxl_database.csv'), this.file('scp_statements.csv')]).then(([a, b]) => {
      const ecgs = readIndex(a.toString()), count = new Map<string, number>(); for (const e of ecgs) for (const c of Object.keys(e.says)) count.set(c, (count.get(c) ?? 0) + 1);
      return { ecgs, statements: rowsOf(b.toString()).map((r): Statement => ({ code: r['']!, name: r['description']!, kind: r['rhythm'] === '1.0' ? 'rhythm' : r['diagnostic'] === '1.0' ? 'diagnosis' : 'shape', count: count.get(r['']!) ?? 0 })).filter((s) => s.count) };
    }).catch((e) => { this.index = null; throw e; }));
  }
  private measured() {
    const at = path.join(this.dir, 'measures.json');
    return (this.measuring ??= (async () => {
      if (!fs.existsSync(at)) {
        // Large, and without quotes: split plainly.
        const [head, ...lines] = (await this.fetched(PLUS)).toString().split(/\r?\n/), cols = head!.replace(/^\uFEFF/, '').split(','), id = cols.indexOf('ecg_id'), of = Object.entries(MEASURES).map(([k, c]) => [k, cols.indexOf(c)] as const);
        this.keep(at, JSON.stringify(Object.fromEntries(lines.filter(Boolean).map((l) => { const f = l.split(','); return [f[id], Object.fromEntries(of.map(([k, i]) => [k, f[i] ? Math.round(Number(f[i])) : null]))]; }))));
      }
      return (this.measures = new Map(Object.entries(JSON.parse(fs.readFileSync(at, 'utf8')) as Record<string, Measures>).map(([k, v]) => [Number(k), v])));
    })().catch((e) => { this.measuring = null; throw e; }));
  }
  async find(a: Asked, here: Map<string, string>): Promise<Answer> {
    const { ecgs, statements } = await this.all(), wait = this.measured();
    // Only a search by measurement has to wait for them.
    if (Object.keys(a.ranges).length || fs.existsSync(path.join(this.dir, 'measures.json'))) await wait; else wait.catch(() => undefined);
    const found = search(ecgs, new Set(statements.filter((s) => s.kind === 'rhythm').map((s) => s.code)), a, this.measures);
    return { total: found.length, ecgs: found.slice(a.from, a.from + PAGE).map(({ file: _, ...e }) => ({ ...e, measures: this.measures?.get(e.id) ?? null, here: here.get(String(e.id)) ?? null })) };
  }
  /** At 250 samples a second: plenty to look at, half the size, and byte for byte what Casebook keeps. */
  async signal(id: number): Promise<Signal> {
    const e = (await this.all()).ecgs.find((x) => x.id === id); if (!e) throw new Error(`PTB-XL has no ECG ${id}`);
    const [hea, dat] = await Promise.all([this.file(`${e.file}.hea`), this.file(`${e.file}.dat`)]), h = readHeader(hea.toString()), s = readSamples(h, dat, 0, h.samples / h.rate), step = Math.round(h.rate / 250);
    const leads = new Map(h.signals.map((x, i) => [x.name.replace(/^AV([RLF])$/i, (_, l: string) => `aV${l.toUpperCase()}`), s[i]!.filter((_, k) => k % step === 0)]));
    return { rate: h.rate / step, leads: Object.fromEntries(LEADS.map((l) => { const v = leads.get(l); if (!v?.length) throw new Error(`ECG ${id} lacks ${l}`); return [l, v]; })) };
  }
  /** Ready to keep. Its title and description say what is seen, never what it is. */
  async item(id: number, saved: string): Promise<{ item: Omit<SignalItem, 'id'>; text: string }> {
    const signal = await this.signal(id), text = JSON.stringify(signal), { ecgs, statements } = await this.all(), e = ecgs.find((x) => x.id === id)!, rate = (await this.measured().catch(() => null))?.get(id)?.rate, about = rate ? Math.round(rate / 5) * 5 : null, url = 'https://physionet.org/content/ptb-xl/1.0.3/', author = 'Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T';
    const said = Object.entries(e.says).map(([c, n]) => `${statements.find((s) => s.code === c)?.name ?? c}${n && n < 100 ? ` (${n}% likely)` : ''}`).join(', ');
    return { text, item: {
      format: 2, kind: 'signal', title: about ? `An ECG, rate about ${about}` : 'An ECG', alt: about ? `An ECG with a rate of about ${about} a minute.` : 'An ECG.',
      source: { site: 'ptb-xl', ref: String(id), url, author, saved, says: `${said ? said.charAt(0).toUpperCase() + said.slice(1) : 'No finding given'}${e.human ? '' : ' (not human-checked)'}.${e.report ? ` Report: ${e.report}` : ''}` },
      licence: 'CC BY 4.0', credit: [{ text: `ECG ${id} from ` }, { text: 'PTB-XL', url }, { text: ` (${author}), PhysioNet` }], checked: null,
      media: { file: 'signal.json', sha256: sha256(text), rate: signal.rate, seconds: signal.leads['I']!.length / signal.rate, leads: LEADS }, marks: [],
    } };
  }
}
const LEADS = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
