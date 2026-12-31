/**
 * An ECG or rhythm strip, drawn from its samples as it would print: 25 mm/s, 10 mm/mV, on 1 mm and 5 mm squares, after
 * a 1 mV calibration pulse. The drawing's units are millimetres, so the grid is the measure.
 */
import type { Node, Signal, SignalItem, SignalShape } from '../format/schema.ts';
import { drawn, type Drawn } from '../format/tree.ts';
import { boxGrips, hold, type Grip, type Look, type Pt, type Surface } from './surface.ts';
import { FONT, ON_PAPER, badge, colourOf, dashes, esc, gripsSvg, r2 } from './svg.ts';

export const MM_PER_S = 25, MM_PER_MV = 10, LEAD_IN = 10;
const TOP = 3;
/** The usual page: each row's four leads, a quarter of the time apiece, over one lead for the whole of it. */
const TWELVE = [['I', 'aVR', 'V1', 'V4'], ['II', 'aVL', 'V2', 'V5'], ['III', 'aVF', 'V3', 'V6']];

/** What to draw: the 12-lead page, or one row for each lead named. */
export type Layout = { kind: 'twelve'; rhythm: string } | { kind: 'rows'; leads: string[] };
/** One stretch of one lead on the page. Everything that turns a place on the page into lead, seconds and mV, or back, goes through these. */
export interface Cell { lead: string; from: number; to: number; x: number; zero: number; top: number; bottom: number; first: boolean }
export interface Page { width: number; height: number; cells: Cell[] }

export const layoutsOf = (leads: string[]): { name: string; layout: Layout }[] => {
  const rows = leads.map((l) => ({ name: l, layout: { kind: 'rows', leads: [l] } as Layout }));
  if (TWELVE.flat().every((l) => leads.includes(l))) return [{ name: '12-lead', layout: { kind: 'twelve', rhythm: 'II' } }, { name: 'Rhythm strip (II)', layout: { kind: 'rows', leads: ['II'] } }];
  return leads.length > 1 ? [{ name: 'Both leads', layout: { kind: 'rows', leads } }, ...rows] : rows;
};

const pages = new WeakMap<Signal, Map<string, Page>>();
/** Kept, since it reads every sample and is asked for on every movement of the pointer. */
export function pageOf(signal: Signal, seconds: number, layout: Layout): Page {
  const key = JSON.stringify(layout), known = pages.get(signal) ?? new Map<string, Page>(), page = known.get(key) ?? layOut(signal, seconds, layout);
  pages.set(signal, known.set(key, page));
  return page;
}
function layOut(signal: Signal, seconds: number, layout: Layout): Page {
  const rows = layout.kind === 'twelve'
    ? [...TWELVE.map((r) => r.map((lead, c) => ({ lead, from: (c * seconds) / 4, to: ((c + 1) * seconds) / 4 }))), [{ lead: layout.rhythm, from: 0, to: seconds }]]
    : layout.leads.map((lead) => [{ lead, from: 0, to: seconds }]);
  let y = TOP;
  const cells = rows.flatMap((row) => {
    // Room for the tallest thing in the row, and never less than 1.3 mV either way.
    let up = 13, down = 13;
    for (const c of row) for (const v of (signal.leads[c.lead] ?? []).slice(Math.round(c.from * signal.rate), Math.round(c.to * signal.rate))) { up = Math.max(up, (v / 1000) * MM_PER_MV + 4); down = Math.max(down, (-v / 1000) * MM_PER_MV + 3); }
    const top = y, zero = Math.ceil(top + up), bottom = Math.ceil(zero + down);
    y = bottom;
    return row.map((c, i) => ({ ...c, x: LEAD_IN + c.from * MM_PER_S, zero, top, bottom, first: i === 0 }));
  });
  return { width: LEAD_IN + seconds * MM_PER_S, height: y + TOP, cells };
}
export const xOf = (c: Cell, t: number) => c.x + (t - c.from) * MM_PER_S;
export const yOf = (c: Cell, mv: number) => c.zero - mv * MM_PER_MV;
/** What is at a place on the page: its lead, seconds and millivolts, held inside `within` if given, else the nearest cell. */
export function placeAt(page: Page, x: number, y: number, within?: Cell): { cell: Cell; t: number; mv: number } {
  const off = (c: Cell) => Math.hypot(Math.max(c.x - x, 0, x - xOf(c, c.to)), 3 * Math.max(c.top - y, 0, y - c.bottom));
  const cell = within ?? page.cells.reduce((a, b) => (off(b) < off(a) ? b : a));
  return { cell, t: cell.from + (hold(x, cell.x, xOf(cell, cell.to)) - cell.x) / MM_PER_S, mv: (cell.zero - hold(y, cell.top, cell.bottom)) / MM_PER_MV };
}

/** The beats in a stretch of one lead, in seconds: where it swings furthest from its middle, at least 200 ms apart. From Casebook. */
export function beatsIn(samples: number[], rate: number, from: number, to: number): number[] {
  const a = Math.max(0, Math.round(from * rate)), b = Math.min(samples.length, Math.round(to * rate)), out: number[] = [];
  if (b <= a) return out;
  const sorted = samples.slice(a, b).sort((x, y) => x - y), middle = sorted[Math.floor(sorted.length / 2)]!, swing = (i: number) => Math.abs(samples[i]! - middle);
  let most = 0;
  for (let i = a; i < b; i++) most = Math.max(most, swing(i));
  for (let i = a; i < b; ) {
    if (most > 0 && swing(i) > most / 2) {
      let top = i;
      for (let j = i; j < Math.min(b, i + Math.round(0.12 * rate)); j++) if (swing(j) > swing(top)) top = j;
      out.push(top / rate); i = top + Math.round(0.2 * rate);
    } else i++;
  }
  return out;
}

const known = new WeakMap<Signal, Map<string, number[]>>();
/** Kept, as it's asked for on every movement of the pointer. */
export function beatsOf(signal: Signal, lead: string, from: number, to: number): number[] {
  const all = known.get(signal) ?? new Map<string, number[]>(), key = `${lead} ${from} ${to}`, b = all.get(key) ?? beatsIn(signal.leads[lead] ?? [], signal.rate, from, to);
  if (all.size > 500) all.clear(); known.set(signal, all.set(key, b)); return b;
}
/** The peak or trough nearest a time: whichever swings furthest within 80 ms. */
function topNear(v: number[], rate: number, t: number): number {
  const a = Math.max(0, Math.round((t - 0.08) * rate)), b = Math.min(v.length, Math.round((t + 0.08) * rate) + 1), some = v.slice(a, b), mid = [...some].sort((x, y) => x - y)[some.length >> 1] ?? 0;
  return some.length ? (a + some.reduce((best, x, i) => (Math.abs(x - mid) > Math.abs(some[best]! - mid) ? i : best), 0)) / rate : t;
}

const trace = (s: number[], rate: number, c: Cell) => {
  const a = Math.round(c.from * rate), z = Math.min(Math.round(c.to * rate), s.length), out: string[] = [];
  for (let i = a; i < z; i++) out.push(`${r2(c.x + ((i - a) * MM_PER_S) / rate)} ${r2(yOf(c, s[i]! / 1000))}`);
  return `M${out.join('L')}`;
};

/** The paper: grid, calibration pulses, leads and traces, without the marks. */
export function drawPaper(page: Page, signal: Signal): string {
  const grid = `grid-${Math.round(page.width)}-${page.height}-${page.cells.length}`, minor = [1, 2, 3, 4].map((k) => `M${k} 0V5M0 ${k}H5`).join('');
  return `<defs><pattern id="${grid}" width="5" height="5" patternUnits="userSpaceOnUse"><path d="${minor}" stroke="#f4d3cc" stroke-width=".1"/><path d="M0 0V5M0 0H5" stroke="#e29d91" stroke-width=".2"/></pattern></defs>
<rect width="100%" height="100%" fill="#fffaf6"/><rect width="100%" height="100%" fill="url(#${grid})"/>
${page.cells.map((c) => `${c.first ? `<path d="M.5 ${c.zero}h2v${-MM_PER_MV}h5v${MM_PER_MV}h2" fill="none" stroke="#1d1b18" stroke-width=".3"/>` : `<path d="M${c.x} ${c.zero - 3}v6" stroke="#1d1b18" stroke-width=".3"/>`}<path d="${trace(signal.leads[c.lead] ?? [], signal.rate, c)}" fill="none" stroke="#1d1b18" stroke-width=".3" stroke-linejoin="round"/><text x="${c.x + 1.5}" y="${c.top + 4}" font-size="3.2" font-weight="700" fill="#1d1b18" ${FONT}>${esc(c.lead)}</text>`).join('\n')}`;
}
type Marks = Drawn<SignalShape>[];
/** The whole drawing as one SVG, marks and all: for a thumbnail, a page elsewhere, or a picture. */
export function drawSignal(item: { alt: string; media: SignalItem['media']; marks: Node[] }, signal: Signal, layout: Layout, marked = true): string {
  const s = signalSurface(item.media, drawn<SignalShape>(item.marks), signal, layout), [, , w, h] = s.view;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(w)} ${h}" role="img" aria-label="${esc(item.alt.replace(/\.$/, ''))}. Drawn at 25 mm a second and 10 mm a millivolt.">${drawPaper(s.page, signal)}${marked ? s.marks({ u: w / 1100, chosen: new Set() }) : ''}</svg>`;
}

const ms = (t: number) => Math.round(t * 1000) / 1000, hundredth = (v: number) => Math.round(v * 100) / 100;
/** Edges that tell marks' boxes apart without colour, as Casebook draws them: plain, dashed, dotted, dash and dot. In mm. */
export const EDGE = ['', '1.8 1', '0 .9', '2.4 .9 0 .9'];
/** Seconds as a person says them. */
const s2 = (t: number) => `${hundredth(t).toFixed(2)}`;

/** A signal, to draw on. x is time wherever you are on the page, so a lead and a time are always one place. */
export function signalSurface(media: SignalItem['media'], marks: Marks, signal: Signal, layout: Layout): Surface<SignalShape> & { page: Page } {
  const page = pageOf(signal, media.seconds, layout), end = media.seconds, view: Surface<SignalShape>['view'] = [0, 0, page.width, page.height];
  /** Where a lead shows a time, or else where it shows at all. */
  const cellFor = (lead: string, t: number) => page.cells.find((c) => c.lead === lead && t >= c.from && t <= c.to && c.to - c.from === end) ?? page.cells.find((c) => c.lead === lead && t >= c.from && t <= c.to) ?? page.cells.find((c) => c.lead === lead);
  const edges = (s: SignalShape & { shape: 'box' }, c: Cell) => [xOf(c, Math.max(s.from, c.from)), s.mv ? Math.max(c.top, yOf(c, s.mv[1])) : c.top + 0.5, xOf(c, Math.min(s.to, c.to)), s.mv ? Math.min(c.bottom, yOf(c, s.mv[0])) : c.bottom - 0.5] as const;
  type Beats = SignalShape & { shape: 'beats' };
  const found = (s: { lead: string; from: number; to: number }, from = s.from, to = s.to) => beatsOf(signal, s.lead, from, to), beatTimes = (s: Beats) => s.times ?? found(s);
  const beatOf = (grip: string | null) => { const m = /^b(\d+)$/.exec(grip ?? ''); return m && Number(m[1]); };
  /** Its stretch changed: beats someone has corrected stay as they are, and any newly in reach are found. */
  const stretch = (s: Beats, from: number, to: number): Beats => ({ ...s, from, to, ...(s.times && { times: [...found(s, 0, end).filter((t) => (t >= from && t < s.from) || (t > s.to && t <= to)), ...s.times.filter((t) => t >= from && t <= to)].sort((a, b) => a - b) }) });
  /** On the page, the stretch of a lead its beats are in: a box round them, under everything else. */
  const zone = (c: Cell, from: number, to: number, colour: string, u: number, strong: boolean) => `<rect x="${r2(xOf(c, Math.max(from, c.from)))}" y="${c.top + 0.5}" width="${r2((Math.min(to, c.to) - Math.max(from, c.from)) * MM_PER_S)}" height="${c.bottom - c.top - 1}" rx=".8" fill="${colour}" fill-opacity="${strong ? 0.12 : 0.05}" stroke="${colour}" stroke-width="${r2((strong ? 2.2 : 1.2) * u)}" stroke-opacity="${strong ? 1 : 0.5}"/>`;
  const arrow = (x: number, tip: number, colour: string, heavy = false) => `<path d="M${r2(x - 1)} ${r2(tip - 1.8)}L${r2(x)} ${r2(tip)}L${r2(x + 1)} ${r2(tip - 1.8)}Z" fill="${colour}" stroke="${colour}" stroke-width="${heavy ? 0.6 : 0.25}" stroke-linejoin="round"/>`;
  const arrows = (c: Cell, from: number, to: number) => found({ lead: c.lead, from, to }).map((t) => arrow(xOf(c, t), tipAt(c, signal.leads[c.lead] ?? [], t), ON_PAPER.green)).join('');
  /** Along the top of that box, clear of the lead's name and of the beats, so neither is chosen by mistake. */
  const badgeAt = (c: Cell, s: Beats, tips: Pt[], u: number): Pt => {
    const r = 11 * u, y = Math.max(c.top + 0.5, r), lo = Math.max(xOf(c, Math.max(s.from, c.from)), c.x + 8) + r, hi = xOf(c, Math.min(s.to, c.to)) - r;
    for (let x = lo; x <= hi; x++) if (tips.every((t) => Math.abs(t[0] - x) > r + 1.5 || t[1] > y + r + 1.5)) return [x, y];
    return [lo, y];
  };
  /** Just above the highest point nearby, so a time near enough will do. */
  const tipAt = (c: Cell, samples: number[], t: number) => { let peak = -Infinity; for (let j = Math.round((t - 0.04) * signal.rate); j <= (t + 0.04) * signal.rate; j++) peak = Math.max(peak, samples[j] ?? -Infinity); return Math.max(c.top + 2, yOf(c, peak / 1000) - 1.5); };
  const spanOf = (path: Pt[]) => { const a = placeAt(page, ...path[0]!), b = placeAt(page, ...path.at(-1)!, a.cell); return { cell: a.cell, from: Math.min(a.t, b.t), to: Math.max(a.t, b.t), lo: Math.min(a.mv, b.mv), hi: Math.max(a.mv, b.mv) }; };
  const grips = (s: SignalShape): Grip[] => {
    if (s.shape === 'arrow') return [];
    const c = cellFor(s.lead, (s.from + s.to) / 2); if (!c || s.from >= c.to || s.to <= c.from) return [];
    if (s.shape === 'beats') return [...page.cells.filter((x) => x.lead === s.lead).flatMap((x) => boxGrips(xOf(x, s.from), x.top, Math.min(xOf(x, s.to), page.width - 1.6), x.bottom, [...(s.from >= x.from && s.from < x.to ? ['w'] : []), ...(s.to > x.from && s.to <= x.to ? ['e'] : [])])),
      // On each stretch of the page that shows it: a 12-lead has lead II twice.
      ...beatTimes(s).flatMap((t, i) => page.cells.filter((x) => x.lead === s.lead && t >= x.from && t < x.to).map((x): Grip => ({ id: `b${i}`, name: `Beat ${i + 1}, ${s2(t)} s`, at: [xOf(x, t), tipAt(x, signal.leads[s.lead] ?? [], t) - 0.9], bare: true })))];
    return boxGrips(...edges(s, c), s.mv ? undefined : ['w', 'e']);
  };

  const boxes = marks.filter((m) => m.shape.shape === 'box' && m.n !== null), several = boxes.some((m) => boxes.some((x) => x !== m && x.n === m.n));
  const one = (m: Marks[number], c: Cell, look: Look): string => {
    const s = m.shape, n = m.n;
    if (s.lead !== c.lead) return '';
    const { u } = look, k = look.fit ?? u, colour = colourOf(ON_PAPER, m), lit = !!look.lit?.has(m.id), chosen = look.chosen.has(m.id);
    const g = (inner: string) => `<g data-id="${esc(m.id)}"${chosen ? ' class="chosen"' : ''}${look.lit && !lit ? ' opacity=".4"' : ''}>${inner}</g>`;
    if (s.shape === 'box') {
      if (s.from >= c.to || s.to <= c.from) return '';
      const [x0, y0, x1, y1] = edges(s, c);
      return g(`<rect x="${r2(x0)}" y="${r2(y0)}" width="${r2(x1 - x0)}" height="${r2(y1 - y0)}" rx=".8" fill="${colour}" fill-opacity="${m.fill ? 0.3 : m.fill === false ? 0 : lit || chosen ? 0.18 : 0.08}" stroke="${colour}" stroke-width="${r2((chosen || lit ? 2.6 : 1.7) * k)}"${m.line ? dashes(m.line, 0.5) : several && n !== null && EDGE[n % 4] ? ` stroke-dasharray="${EDGE[n % 4]}" stroke-linecap="${n % 4 > 1 ? 'round' : 'butt'}"` : ''}/>${n === null ? '' : badge(...(chosen ? [x0 - 17 * k, Math.max(y0, 11 * k)] as const : [x0, y0] as const), n + 1, k, colour, '#fff')}`);
    }
    const samples = signal.leads[s.lead] ?? [], inside = (t: number) => t >= c.from && t < c.to, beats = s.shape === 'beats' ? beatTimes(s) : [s.at], tips: Pt[] = [];
    let out = '';
    for (const t of beats.filter(inside)) {
      const x = xOf(c, t), tip = tipAt(c, samples, t), base = tip - 1.8, heavy = chosen || lit;
      tips.push([x, base]);
      out += `${arrow(x, tip, colour, heavy)}<circle cx="${r2(x)}" cy="${r2((tip + base) / 2)}" r="${r2(12 * u)}" fill="transparent"/>`;
      if (s.text) out += `<text x="${r2(x)}" y="${r2(base - 0.6)}" font-size="2.6" font-weight="700" text-anchor="middle" fill="${colour}" ${FONT}>${esc(s.text)}</text>`;
    }
    if (!tips.length) return '';
    if (s.shape === 'beats' && s.gaps) beats.slice(1).forEach((b, i) => {
      const a = beats[i]!; if (!inside(a) || !inside(b)) return;
      const xa = xOf(c, a), xb = xOf(c, b), y = c.bottom - 1;
      out += `<path d="M${r2(xa + 0.3)} ${y - 0.8}V${y}H${r2(xb - 0.3)}V${y - 0.8}" fill="none" stroke="${colour}" stroke-width="${lit ? 0.45 : 0.25}"/><text x="${r2((xa + xb) / 2)}" y="${y - 1}" font-size="2.2" font-weight="600" text-anchor="middle" fill="${colour}" ${FONT}>${Math.round((b - a) * 1000)}</text>`;
    });
    return g(out + (n === null ? '' : badge(...(s.shape === 'beats' ? badgeAt(c, s, tips, k) : [tips[0]![0] + 1 + 12 * k, tips[0]![1] + 0.5] as const), n + 1, k, colour, '#fff')));
  };

  return {
    page, view, size: [view[2], view[3]], step: 0.25, edges: several ? EDGE : null, tools: ['select', 'box', 'arrow', 'beats'], grips,
    marks(look) {
      const under = page.cells.map((c) => marks.map((m) => { const s = m.shape; return s.shape !== 'beats' || s.lead !== c.lead || s.from >= c.to || s.to <= c.from ? '' : `<g data-id="${esc(m.id)}" data-zone=""${look.lit && !look.lit.has(m.id) ? ' opacity=".4"' : ''}>${zone(c, s.from, s.to, colourOf(ON_PAPER, m), look.fit ?? look.u, !!look.lit?.has(m.id) || look.chosen.has(m.id))}</g>`; }).join('')).join('');
      const all = under + page.cells.map((c) => marks.map((m) => one(m, c, look)).join('')).join('');
      const m = marks.find((x) => x.id === look.held);
      return all + (m ? gripsSvg(grips(m.shape), look.u, colourOf(ON_PAPER, m), look.grip) : '');
    },
    make(tool, path, u) {
      const { cell, from, to, lo, hi } = spanOf(path), lead = cell.lead;
      if (tool === 'arrow') return { id: '', shape: 'arrow', lead, at: ms(placeAt(page, ...path.at(-1)!, cell).t) };
      // A click on a lead takes all of it that's there.
      if (tool === 'beats' && (to - from) * MM_PER_S < 6 * u) return { id: '', shape: 'beats', lead, from: cell.from, to: cell.to };
      if ((to - from) * MM_PER_S < 6 * u) return null;
      if (tool === 'beats') return { id: '', shape: 'beats', lead, from: ms(from), to: ms(to) };
      // Drawn flat, or over the whole row, it means the whole height.
      return (hi - lo) * MM_PER_MV < 6 * u ? { id: '', shape: 'box', lead, from: ms(from), to: ms(to) } : { id: '', shape: 'box', lead, from: ms(from), to: ms(to), mv: [hundredth(lo), hundredth(hi)] };
    },
    trail(tool, path, u) {
      const { cell, from, to, lo, hi } = spanOf(path), x = xOf(cell, from), w = (to - from) * MM_PER_S, flat = (hi - lo) * MM_PER_MV < 6 * u;
      if (tool === 'arrow') { const at = xOf(cell, placeAt(page, ...path.at(-1)!, cell).t); return `<path d="M${r2(at)} ${cell.top}V${cell.bottom}" stroke="#006f66" stroke-width="${r2(1.5 * u)}"/>`; }
      if (tool === 'beats') { const [a, b] = w < 6 * u ? [cell.from, cell.to] : [from, to]; return zone(cell, a, b, ON_PAPER.green, u, true) + arrows(cell, a, b); }
      return `<rect x="${r2(x)}" y="${r2(flat ? cell.top + 0.5 : yOf(cell, hi))}" width="${r2(w)}" height="${r2(flat ? cell.bottom - cell.top - 1 : (hi - lo) * MM_PER_MV)}" rx=".8" fill="#006f66" fill-opacity=".12" stroke="#006f66" stroke-width="${r2(2 * u)}" stroke-dasharray="${r2(6 * u)} ${r2(4 * u)}"/>`;
    },
    preview(tool, at, u) {
      if (tool !== 'beats') return ''; const over = at && placeAt(page, ...at).cell;
      return `<g pointer-events="none">${page.cells.map((c) => (c === over ? zone(c, c.from, c.to, ON_PAPER.green, u, true) + arrows(c, c.from, c.to) : `<g opacity=".4">${arrows(c, c.from, c.to)}</g>`)).join('')}</g>`;
    },
    start(tool) {
      const c = page.cells.find((x) => x.to - x.from === end) ?? page.cells[0]!, mid = (c.from + c.to) / 2;
      if (tool === 'arrow') return { id: '', shape: 'arrow', lead: c.lead, at: ms(mid) };
      if (tool === 'beats') return { id: '', shape: 'beats', lead: c.lead, from: 0, to: end };
      return { id: '', shape: 'box', lead: c.lead, from: ms(mid - 0.25), to: ms(mid + 0.25), mv: [-0.5, 0.5] };
    },
    move(s, grip, [dx, dy]) {
      const dt = dx / MM_PER_S, dv = -dy / MM_PER_MV;
      if (grip) {
        if (s.shape === 'arrow') return s;
        const b = beatOf(grip);
        // Between its neighbours, so they keep their order.
        if (s.shape === 'beats') { const t = beatTimes(s); return b !== null ? { ...s, times: t.map((x, i) => (i === b ? ms(hold(x + dt, (t[i - 1] ?? s.from - 0.04) + 0.04, (t[i + 1] ?? s.to + 0.04) - 0.04)) : ms(x))) } : stretch(s, grip === 'w' ? ms(hold(s.from + dt, 0, s.to - 0.04)) : s.from, grip === 'e' ? ms(hold(s.to + dt, s.from + 0.04, end)) : s.to); }
        const o = { ...s };
        if (grip.includes('w')) o.from = ms(hold(s.from + dt, 0, s.to - 0.04));
        if (grip.includes('e')) o.to = ms(hold(s.to + dt, s.from + 0.04, end));
        if (o.shape === 'box' && s.shape === 'box' && s.mv) o.mv = [grip.includes('s') ? hundredth(Math.min(s.mv[0] + dv, s.mv[1] - 0.05)) : s.mv[0], grip.includes('n') ? hundredth(Math.max(s.mv[1] + dv, s.mv[0] + 0.05)) : s.mv[1]];
        return o;
      }
      // All of it: along in time, and onto another lead if it's carried there.
      const mid = s.shape === 'arrow' ? s.at : (s.from + s.to) / 2, was = cellFor(s.lead, mid);
      if (!was) return s;
      const shift = s.shape === 'arrow' ? hold(dt, -s.at, end - s.at) : hold(dt, -s.from, end - s.to), height = s.shape === 'box' && s.mv ? (s.mv[0] + s.mv[1]) / 2 : 0, y = yOf(was, height) + dy;
      const now = y >= was.top && y <= was.bottom ? was : placeAt(page, xOf(was, mid) + shift * MM_PER_S, y).cell, lead = now.lead;
      if (s.shape === 'arrow') return { ...s, lead, at: ms(s.at + shift) };
      // Elsewhere, its beats are other beats.
      if (s.shape === 'beats') { const { times: _, ...rest } = s, [a, b] = [ms(s.from + shift), ms(s.to + shift)]; return lead !== s.lead ? { ...rest, lead, from: a, to: b } : shift ? stretch(s, a, b) : s; }
      const o = { ...s, lead, from: ms(s.from + shift), to: ms(s.to + shift) };
      if (o.shape === 'box' && s.shape === 'box' && s.mv) { const by = (now.zero - y) / MM_PER_MV - height; o.mv = [hundredth(s.mv[0] + by), hundredth(s.mv[1] + by)]; }
      return o;
    },
    addPoint(s, at) {
      if (s.shape !== 'beats') return null; const { t: near, cell } = placeAt(page, ...at), all = beatTimes(s), v = signal.leads[s.lead] ?? [], t = ms(topNear(v, signal.rate, near)); if (cell.lead !== s.lead) return null;
      return t < s.from || t > s.to || all.some((x) => Math.abs(x - t) < 0.08) ? null : { ...s, times: [...all.map(ms), t].sort((a, b) => a - b) };
    },
    dropPoint(s, grip) {
      const b = beatOf(grip); if (s.shape !== 'beats' || b === null) return null; const t = beatTimes(s);
      return t.length < 2 ? null : { ...s, times: t.filter((_, i) => i !== b).map(ms) };
    },
    warn(s) {
      const [a, b] = s.shape === 'arrow' ? [s.at, s.at] : [s.from, s.to];
      if (!TWELVE.flat().every((l) => media.leads.includes(l)) || s.lead === 'II') return '';
      const c = Math.floor(TWELVE.findIndex((r) => r.includes(s.lead)) >= 0 ? TWELVE.find((r) => r.includes(s.lead))!.indexOf(s.lead) : 0), from = (c * end) / 4, to = ((c + 1) * end) / 4;
      return b < from || a >= to ? `Not on the 12-lead: it shows ${s.lead} from ${s2(from)} to ${s2(to)} s only.` : '';
    },
    say(s) {
      if (s.shape === 'arrow') return `Arrow, ${s.lead}, ${s2(s.at)} s`;
      if (s.shape === 'beats') return `${beatTimes(s).length} beats, ${s.lead}, ${s2(s.from)} to ${s2(s.to)} s`;
      return `Box, ${s.lead}, ${s2(s.from)} to ${s2(s.to)} s`;
    },
  };
}
