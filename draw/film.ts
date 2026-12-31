/**
 * Shrinks a picture to a small grey square, black where the picture isn't, always in the same way. Browsers each shrink a
 * little differently, and that was enough to change where one bone was told from the next.
 * @param rgba the picture's pixels, w × h of them. Every one counts, by how near it is (a triangle filter).
 */
export function squareOf(rgba: Uint8ClampedArray, w: number, h: number, n: number): Float32Array {
  const s = Math.max(w, h), step = s / n, reach = Math.max(1, step);
  const near = (size: number) => Array.from({ length: n }, (_, i) => {
    const mid = (i + 0.5) * step - (s - size) / 2 - 0.5, all: [at: number, much: number][] = []; let sum = 0;
    for (let k = Math.ceil(mid - reach); k <= mid + reach; k++) { const much = 1 - Math.abs(k - mid) / reach; sum += much; if (k >= 0 && k < size) all.push([k, much]); }
    return all.map(([at, much]) => [at, much / sum] as const);
  });
  const across = near(w), down = near(h), thin = new Float32Array(n * h), out = new Float32Array(n * n);
  for (let y = 0; y < h; y++) for (let x = 0; x < n; x++) { let t = 0; for (const [k, much] of across[x]!) { const i = (y * w + k) * 4; t += much * (0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!); } thin[y * n + x] = t; }
  for (let y = 0; y < n; y++) for (const [k, much] of down[y]!) for (let x = 0; x < n; x++) out[y * n + x]! += much * thin[k * n + x]!;
  return out;
}

/**
 * What's worth seeing in a picture with a plain border: its x, y, width and height, as fractions. Stray specks and letters in
 * the border don't count; null if there's little to gain. The border is whatever shade its corners are, if they agree.
 * @param rgba the picture's pixels, w × h of them.
 */
export function contentOf(rgba: Uint8ClampedArray, w: number, h: number): [number, number, number, number] | null {
  const grey = (x: number, y: number) => { const i = (y * w + x) * 4; return 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!; };
  const corners = [grey(0, 0), grey(w - 1, 0), grey(0, h - 1), grey(w - 1, h - 1)].sort((a, b) => a - b), edge = (corners[1]! + corners[2]!) / 2; if (corners[2]! - corners[1]! > 16) return null;
  const rows = new Uint32Array(h), cols = new Uint32Array(w); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(grey(x, y) - edge) > 24) { rows[y]!++; cols[x]!++; }
  // The longest run of rows, then columns, with a fair amount in them, small gaps allowed.
  const run = (n: Uint32Array, across: number): [number, number] | null => {
    const need = Math.max(2, across * 0.04), gap = n.length * 0.03; let best: [number, number] | null = null, from = -1, last = -1;
    for (let i = 0; i <= n.length; i++) { if (i < n.length && n[i]! >= need) { if (from < 0) from = i; last = i; } else if (from >= 0 && (i === n.length || i - last > gap)) { if (!best || last - from > best[1] - best[0]) best = [from, last]; from = -1; } }
    return best;
  };
  const down = run(rows, w), across = run(cols, h); if (!down || !across) return null;
  const pad = 0.02, x0 = Math.max(0, across[0] / w - pad), y0 = Math.max(0, down[0] / h - pad), x1 = Math.min(1, (across[1] + 1) / w + pad), y1 = Math.min(1, (down[1] + 1) / h + pad);
  return (x1 - x0) * (y1 - y0) > 0.9 ? null : [x0, y0, x1 - x0, y1 - y0];
}
