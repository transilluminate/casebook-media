/** Where the number goes on something that moves: somewhere that suits every frame, so it can be read as the clip plays. */
import type { Pt } from './surface.ts';

type Run = Pt[][];
const kept = new WeakMap<Run, Map<string, (frame: number) => Pt>>();
/** How far off the edge a number can be and still be plainly that shape's, as a share of the picture's longer side. */
const NEAR = 0.025;
/**
 * run: the line on each frame, with as many points on every one. It stays in one place if there's one that's always by
 * the line. If there isn't it goes along with the calmest part of it, evened out. Towards the top, other things being equal.
 */
export function steady(run: Run, [first, last]: [number, number], loops: boolean, view: readonly number[], long: number): (frame: number) => Pt {
  const key = [first, last, loops, view].join(), had = kept.get(run)?.get(key); if (had) return had;
  const on = run.slice(first, last + 1), n = on[0]!.length, T = on.length, step = Math.max(1, Math.round(n / 48)), edge = 0.03 * Math.max(view[2]!, view[3]!), seen = ([x, y]: Pt) => x > view[0]! + edge && y > view[1]! + edge && x < view[0]! + view[2]! - edge && y < view[1]! + view[3]! - edge;
  const all = Array.from({ length: Math.ceil(n / step) }, (_, k) => k * step).map((i) => {
    const at: Pt = [on.reduce((t, p) => t + p[i]![0], 0) / T, on.reduce((t, p) => t + p[i]![1], 0) / T]; let off = 0;
    for (const p of on) { let least = Infinity; for (const q of p) { const d = (q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2; if (d < least) least = d; } off = Math.max(off, Math.sqrt(least)); }
    return { i, at, off, roams: Math.max(...on.map((p) => Math.hypot(p[i]![0] - at[0], p[i]![1] - at[1]))) };
  });
  const could = all.some((c) => seen(c.at)) ? all.filter((c) => seen(c.at)) : all, top = Math.min(...could.map((c) => c.at[1])), tall = Math.max(1, Math.max(...could.map((c) => c.at[1])) - top), best = (of: (c: (typeof all)[number]) => number, from = could) => from.reduce((a, b) => (of(b) + 0.03 * long * ((b.at[1] - top) / tall) < of(a) + 0.03 * long * ((a.at[1] - top) / tall) ? b : a));
  const close = could.filter((c) => c.off <= NEAR * long); let where: (frame: number) => Pt;
  if (close.length) { const { at } = best((c) => c.off, close); where = () => at; }
  else {
    const { i } = best((c) => c.roams), wide = Math.min(4, (T - 1) >> 1), way = on.map((_, f): Pt => { let s = 0, x = 0, y = 0; for (let j = -wide; j <= wide; j++) { const k = loops ? (f + j + T) % T : f + j; if (k < 0 || k >= T) continue; const g = Math.exp((-j * j) / 8); s += g; x += g * on[k]![i]![0]; y += g * on[k]![i]![1]; } return [x / s, y / s]; });
    where = (frame) => way[Math.max(0, Math.min(T - 1, frame - first))]!;
  }
  kept.set(run, (kept.get(run) ?? new Map()).set(key, where)); return where;
}
/** The box it fits in over all the frames that play. */
export const span = (run: Run, [first, last]: [number, number]): [number, number, number, number] => { const p = run.slice(first, last + 1).flat(); let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
