/** Small things both kinds of drawing share. Everything here makes SVG as text, so it runs in a browser, a build or a test. */
import type { Style } from '../format/schema.ts';
import { TIP, TURN, WAYS, type Grip } from './surface.ts';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const r2 = (n: number) => Math.round(n * 100) / 100;
/**
 * Colours that tell marks apart. Never the only clue: every shape carries its mark's number too. On paper the first is
 * Casebook's accent, on a scan its overlay yellow. test/draw.test.ts holds each to 4.5:1 against what's behind it.
 */
export const ON_PAPER = { green: '#006f66', orange: '#9a4400', blue: '#1f56b3', purple: '#7a35a0', pink: '#a3123f', yellow: '#6b5900', plain: '#57534e' };
export const ON_SCAN = { yellow: '#ffd23f', blue: '#7fd6ff', pink: '#ff9ed2', green: '#9be88a', orange: '#ffb07a', purple: '#d3b8ff', plain: '#ffffff' };
type Palette = Record<NonNullable<Style['colour']>, string>;
/** The colour chosen for it, or else its number's, in the order above. With neither it's plain. */
export const colourOf = (of: Palette, d: { n: number | null } & Style) => (d.colour ? of[d.colour] : d.n === null ? of.plain : Object.values(of)[d.n % (Object.keys(of).length - 1)]!);
/** Dashes for an outline, for lines about w wide. Dots are round ends with next to nothing between them. */
export const dashes = (line: Style['line'], w: number) => (line === 'dashed' ? ` stroke-dasharray="${r2(3 * w)} ${r2(2.4 * w)}"` : line === 'dotted' ? ` stroke-dasharray="0 ${r2(2.2 * w)}" stroke-linecap="round"` : '');
/** Casebook's type, with a fallback for a drawing that has left home. */
export const FONT_NAME = `'Atkinson Hyperlegible Next', system-ui, sans-serif`, FONT = `font-family="${FONT_NAME}"`;
/** How wide each letter is in bold, in hundredths of its size, from the space on (in ASCII's order). So words can be measured with no page to measure them on. */
const WIDE = [31, 30, 39, 77, 61, 97, 73, 21, 34, 34, 49, 60, 27, 37, 27, 44, 66, 44, 58, 60, 62, 61, 63, 54, 62, 57, 27, 27, 57, 61, 57, 55, 78, 68, 64, 66, 69, 60, 57, 72, 70, 42, 56, 66, 55, 86, 72, 75, 63, 76, 65, 61, 61, 69, 64, 89, 69, 65, 62, 34, 44, 34, 58, 40, 29, 55, 60, 51, 60, 56, 37, 59, 57, 30, 26, 56, 32, 88, 57, 58, 60, 60, 38, 51, 38, 57, 53, 74, 54, 52, 51, 38, 25, 38, 54];
/** From one line of words to the next, for type 1 high. */
export const LEAD = 1.2;
/** The room some words take up, for type 1 high: across and down. */
export const roomFor = (text: string): [number, number] => { const lines = text.split('\n'); return [Math.max(0.3, ...lines.map((l) => [...l.normalize('NFD').replace(/\p{M}/gu, '')].reduce((t, c) => t + (WIDE[c.charCodeAt(0) - 32] ?? 60), 0) / 100)), lines.length * LEAD]; };
/** Words, about their middle, edged in the dark so they show on anything. */
export const wordsSvg = (text: string, [x, y]: readonly [number, number], size: number, colour: string, turn = 0) => { const lines = text.split('\n'); return `<text${turn ? ` transform="rotate(${r2(turn)} ${r2(x)} ${r2(y)})"` : ''} font-size="${r2(size)}" font-weight="700" text-anchor="middle" fill="${colour}" stroke="rgb(0 0 0/.75)" stroke-width="${r2(size * 0.15)}" stroke-linejoin="round" paint-order="stroke" ${FONT}>${lines.map((l, i) => `<tspan x="${r2(x)}" y="${r2(y + ((i - (lines.length - 1) / 2) * LEAD + 0.34) * size)}">${esc(l)}</tspan>`).join('')}</text>`; };
export const TISSUE: Record<string, [name: string, colour: string]> = {
  blood: ['Blood', '#b3283a'], muscle: ['Heart muscle', '#c4605a'], fluid: ['Fluid that shouldn’t be there', '#4f9fd0'], clot: ['Clot', '#8d5a4a'],
  organ: ['Liver, spleen or kidney', '#7d4c38'], vein: ['Vein', '#4a5fa8'], bone: ['Bone', '#d9cdb4'], lung: ['Lung or pleura', '#8fb3a5'], other: ['Something else', '#8b8f98'],
};
const CURSORS = ['ew', 'nwse', 'ns', 'nesw'];
/** What it's turned by: a stalk with an arrow going round. */
const turner = ({ at: [x, y], from }: Grip, u: number) => `<g class="grip grip--turn"><path d="M${r2(from![0])} ${r2(from![1])}L${r2(x)} ${r2(y)}" stroke="rgb(0 0 0/.7)" stroke-width="${r2(3.6 * u)}"/><path d="M${r2(from![0])} ${r2(from![1])}L${r2(x)} ${r2(y)}" stroke="#fff" stroke-width="${r2(1.4 * u)}"/><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(16 * u)}" fill="transparent"/><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(9.5 * u)}" fill="#fff" stroke="#1d1b18" stroke-width="${r2(1.4 * u)}"/><g transform="translate(${r2(x)} ${r2(y)}) scale(${+u.toFixed(4)})"><path d="M3.9 -2.9A4.9 4.9 0 1 0 4.8 1M4.6 -5.6V-2.4H1.4" fill="none" stroke="#1d1b18" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
/** An edge or a corner of the box round something: square, and in line with it. */
const sided = ({ id, at: [x, y], way }: Grip, u: number, colour: string, on: boolean) => { const w = on ? 11 : 8, tilt = way! - WAYS[id]!; return `<g class="grip" style="cursor:${CURSORS[Math.round((((way! % 180) + 180) % 180) / 45) % 4]}-resize"><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(14 * u)}" fill="transparent"/><path d="M${r2(x - (w / 2) * u)} ${r2(y - (w / 2) * u)}h${r2(w * u)}v${r2(w * u)}h${r2(-w * u)}Z"${tilt ? ` transform="rotate(${r2(tilt)} ${r2(x)} ${r2(y)})"` : ''} fill="#fff" stroke="${on ? colour : '#1d1b18'}" stroke-width="${r2((on ? 3 : 1.6) * u)}"/></g>`; };
/** Grips, with a wider unseen target round each for fingers. */
export const gripsSvg = (grips: Grip[], u: number, colour: string, chosen: string | null | undefined) => {
  // On a small box, only its corners show: the edges can still be taken hold of.
  const at = (id: string) => grips.find((g) => g.id === id)?.at, long = (a?: readonly number[], b?: readonly number[]) => (a && b ? Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) / u : Infinity), narrow = long(at('nw'), at('ne')) < 40, short = long(at('nw'), at('sw')) < 40;
  return grips.filter((g) => g.id === chosen || !(narrow && (g.id === 'n' || g.id === 's')) && !(short && (g.id === 'w' || g.id === 'e'))).map((g) => g.id === TURN ? turner(g, u) : g.way !== undefined ? sided(g, u, colour, g.id === chosen) : g.from ? `<g class="grip"><path d="M${r2(g.from[0])} ${r2(g.from[1])}L${r2(g.at[0])} ${r2(g.at[1])}" stroke="rgb(0 0 0/.7)" stroke-width="${r2(3.6 * u)}"/><path d="M${r2(g.from[0])} ${r2(g.from[1])}L${r2(g.at[0])} ${r2(g.at[1])}" stroke="#fff" stroke-width="${r2(1.4 * u)}"/><circle cx="${r2(g.at[0])}" cy="${r2(g.at[1])}" r="${r2(12 * u)}" fill="transparent"/><rect x="${r2(g.at[0] - 4 * u)}" y="${r2(g.at[1] - 4 * u)}" width="${r2(8 * u)}" height="${r2(8 * u)}" transform="rotate(45 ${r2(g.at[0])} ${r2(g.at[1])})" fill="${g.id === chosen ? colour : '#fff'}" stroke="#1d1b18" stroke-width="${r2(1.6 * u)}"/></g>` : g.bare ? (g.id === chosen ? `<circle class="grip" cx="${r2(g.at[0])}" cy="${r2(g.at[1])}" r="${r2(11 * u)}" fill="none" stroke="${colour}" stroke-width="${r2(2.5 * u)}"/>` : '') : `<g class="grip"><circle cx="${r2(g.at[0])}" cy="${r2(g.at[1])}" r="${r2((g.id === TIP ? 9 : 16) * u)}" fill="transparent"/><circle cx="${r2(g.at[0])}" cy="${r2(g.at[1])}" r="${r2((g.id === TIP ? 3.5 : g.id === chosen ? 7 : 5) * u)}" fill="${g.hidden ? '#1d1b18' : '#fff'}" stroke="${colour}" stroke-width="${r2((g.id === chosen && g.id !== TIP ? 3.5 : 2) * u)}"/></g>`).join('');
};
/** A pin, its tip on the spot (drawn at 0 0, pointing down), and how far from it the middle of its head is. */
const PIN = 'M1.6 -1.9C2 -6.4 8.4 -10 10.9 -16.6A11.6 11.6 0 1 0 -10.9 -16.6C-8.4 -10 -2 -6.4 -1.6 -1.9A1.65 1.65 0 0 0 1.6 -1.9Z';
export const HEAD = 20.6;
/** How much room a pin takes up, across and down from its spot. */
export const PIN_ROOM = 28;
/** From the spot to the middle of its pin's head, which leans so many degrees clockwise from straight up. */
export const headOf = (lean: number, u: number): [number, number] => { const a = (lean * Math.PI) / 180; return [HEAD * u * Math.sin(a), -HEAD * u * Math.cos(a)]; };
/** A spot, with its number if it has one. */
export const pin = (x: number, y: number, lean: number, n: number | null, u: number, fill: string, edge: string, ink: string) => {
  const k = n === null ? 0.72 : 1, [dx, dy] = headOf(lean, u * k), put = `translate(${r2(x)} ${r2(y)}) rotate(${r2(lean)}) scale(${+(u * k).toFixed(4)})`, line = (c: string, w: number) => `<path d="${PIN}" transform="${put}" fill="${c}" stroke="${c}" stroke-width="${r2(w / k)}" stroke-linejoin="round"/>`;
  return `${line('rgb(0 0 0/.7)', edge ? 5.6 : 2.6)}${edge ? line(edge, 3) : ''}${line(fill, 0)}${n === null ? `<circle cx="${r2(x + dx)}" cy="${r2(y + dy)}" r="${r2(3 * u)}" fill="${ink}"/>` : badge(x + dx, y + dy, n, u, 'none', ink)}`;
};
export const badge = (x: number, y: number, n: number, u: number, fill: string, ink: string) =>
  `<g class="badge"><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(10 * u)}" fill="${fill}"/><text x="${r2(x)}" y="${r2(y + 4.6 * u)}" font-size="${r2(13 * u)}" font-weight="700" text-anchor="middle" fill="${ink}" ${FONT}>${n}</text></g>`;
