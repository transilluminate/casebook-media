/**
 * Which part of a clip goes round and round without showing. Frames are compared small and blurred, so speckle doesn't
 * count and movement does. A join is judged by the frames either side of it too: a valve half open on its way shut looks
 * like one on its way open, till you see what comes next.
 */
const WIDE = 40;
/** A frame made small: the mean of each patch of the part on show ([x, y, w, h], fractions). */
export function sketch(rgba: ArrayLike<number>, w: number, h: number, [cx, cy, cw, ch]: readonly number[] = [0, 0, 1, 1]): Float32Array {
  const W = WIDE, H = Math.max(4, Math.round((WIDE * ch! * h) / (cw! * w))), sum = new Float32Array(W * H), n = new Float32Array(W * H), x0 = Math.floor(cx! * w), y0 = Math.floor(cy! * h), pw = cw! * w, ph = ch! * h;
  for (let y = y0; y < Math.min(h, y0 + ph); y++) for (let x = x0; x < Math.min(w, x0 + pw); x++) { const k = Math.min(H - 1, Math.floor(((y - y0) * H) / ph)) * W + Math.min(W - 1, Math.floor(((x - x0) * W) / pw)), i = (y * w + x) * 4; sum[k]! += rgba[i]! * 0.3 + rgba[i + 1]! * 0.59 + rgba[i + 2]! * 0.11; n[k]!++; }
  return sum.map((v, k) => v / (n[k] || 1));
}
const apart = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!); return s / a.length; };
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** A frame from each end that are no further apart than two in a row usually are; and one you'd see, but could live with. */
export const SMOOTH = 1.05, SLIGHT = 1.6;
export interface Loops {
  /** How far going from the last frame back to the first is from an ordinary step between two frames: 1 is just like one. */ jump: (first: number, last: number) => number;
  /** The best way to go once round, twice, and so on, for as many as fit. None if nothing in it repeats. */ rounds: [number, number][];
}
export function loopsOf(small: Float32Array[]): Loops {
  const T = small.length, far = Array.from({ length: T }, () => new Float32Array(T)); for (let i = 0; i < T; i++) for (let j = 0; j < i; j++) far[i]![j] = far[j]![i] = apart(small[i]!, small[j]!);
  const step = middle(Array.from({ length: T - 1 }, (_, i) => far[i]![i + 1]!)) || 1e-6;
  /** How unlike one frame and what's round it is to another and what's round that. */
  const unlike = (a: number, b: number) => { let s = 0, n = 0; for (const [k, w] of [[0, 2], [-1, 1], [1, 1], [-2, 0.5], [2, 0.5]] as const) if (a + k >= 0 && b + k >= 0 && a + k < T && b + k < T) { s += w * far[a + k]![b + k]!; n += w; } return n ? s / n : Infinity; };
  // The frame that would have come next should look like the first. At the very end of the clip there is no next: then the last should look like the one before the first, or failing that be one step from it.
  const jump = (a: number, b: number) => (b + 1 < T ? unlike(a, b + 1) : a > 0 ? unlike(a - 1, b) : far[a]![b]!) / step;
  // How unlike frames so far apart are, on the whole. It dips each time round, and the first real dip is once round.
  const lag = Array.from({ length: Math.max(0, T - 2) }, (_, l) => (l ? middle(Array.from({ length: T - l }, (_, i) => far[i]![i + l]!)) : 0));
  let once = 0; for (let l = 3, high = Math.max(lag[1] ?? 0, lag[2] ?? 0); l < lag.length - 1; l++) {
    // As low as it gets before it's risen again.
    if (lag[l]! <= high * 0.88 && lag[l]! <= lag[l - 1]!) { let k = l; while (k + 1 < lag.length && lag[k + 1]! <= lag[k]!) k++; if (Math.max(...lag.slice(k + 1, k + 4)) >= lag[k]! * 1.08) { once = k; break; } }
    high = Math.max(high, lag[l]!);
  }
  const rounds: [number, number][] = [];
  for (let n = 1; once && n <= 4 && once * n <= T; n++) {
    let best: [number, number] | null = null, least = SLIGHT;
    for (let long = Math.round(once * n * (n === 1 ? 0.8 : 0.9)); long <= Math.min(T, Math.round(once * n * (n === 1 ? 1.2 : 1.1))); long++) for (let a = 0; a + long <= T; a++) { const j = jump(a, a + long - 1); if (j < least) { least = j; best = [a, a + long - 1]; } }
    if (best) rounds.push(best); else break;
  }
  return { jump, rounds };
}
