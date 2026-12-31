/**
 * Carries an outline through a clip. No dependencies: runs in the browser and in Node.
 *
 * An outline is a few control points on one or more frames ("keys"), joined by a smooth curve. Between keys the curve
 * follows the clip (pyramidal Lucas–Kanade optical flow at points along it). Parts nobody can see, marked hidden or
 * lying on plain black, have nothing to follow, so they move with the parts that can be seen.
 */
export const PER = 8; // curve points per control point

/** The smooth curve through control points (Catmull–Rom). Control point i is curve point i * PER. */
export function curve(c, closed) {
  const n = c.length, out = [], at = (i) => (closed ? c[(i + n) % n] : c[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < PER; k++) {
      const t = k / PER, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t2 + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t3)));
    }
  }
  if (!closed) out.push([...c[n - 1]]);
  return out;
}

/** n points evenly along a drawn line. */
export function resample(p, n, closed) {
  const q = closed ? [...p, p[0]] : p, d = [0];
  for (let i = 1; i < q.length; i++) d.push(d[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = d[d.length - 1], out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const t = (L * k) / (closed ? n : n - 1);
    while (i < d.length - 1 && d[i] < t) i++;
    const w = d[i] > d[i - 1] ? (t - d[i - 1]) / (d[i] - d[i - 1]) : 0;
    out.push([q[i - 1][0] + (q[i][0] - q[i - 1][0]) * w, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * w]);
  }
  return out;
}

/** A redrawn outline with the same number of points as before, each as near as can be to the one it replaces. */
export function matchTo(drawn, old, closed) {
  const n = old.length, fine = resample(drawn, n * 8, closed);
  let best = null, least = Infinity;
  for (const p of [fine, [...fine].reverse()])
    for (let s = 0; s < (closed ? p.length : 1); s++) {
      const step = closed ? 8 : (p.length - 1) / (n - 1);
      const q = old.map((_, i) => p[Math.round(s + i * step) % p.length]);
      const e = q.reduce((a, b, i) => a + (b[0] - old[i][0]) ** 2 + (b[1] - old[i][1]) ** 2, 0);
      if (e < least) [least, best] = [e, q];
    }
  return best.map((p) => [...p]);
}

const blur = (src, w, h) => {
  const t = new Float32Array(w * h), o = new Float32Array(w * h), k = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = -2; j < 3; j++) s += k[j + 2] * src[y * w + Math.max(0, Math.min(w - 1, x + j))]; t[y * w + x] = s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = -2; j < 3; j++) s += k[j + 2] * t[Math.max(0, Math.min(h - 1, y + j)) * w + x]; o[y * w + x] = s; }
  return o;
};
/** Greyscale at full, half, quarter and eighth size. Dark echoes are lifted (square root), or bright ones run the show. */
export function pyramid(rgba, w, h, levels = 4) {
  let g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = Math.sqrt((rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11) * 255);
  g = blur(g, w, h);
  const out = [{ g, w, h }];
  while (out.length < levels) {
    const p = out[out.length - 1], b = blur(p.g, p.w, p.h), W = p.w >> 1, H = p.h >> 1, d = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = b[y * 2 * p.w + x * 2];
    out.push({ g: d, w: W, h: H });
  }
  return out;
}
const px = ({ g, w, h }, x, y) => {
  x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
  const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * w + i;
  return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + w] * (1 - a) + g[k + w + 1] * a) * b;
};

const R = 7, NW = (2 * R + 1) ** 2, I = new Float32Array(NW), GX = new Float32Array(NW), GY = new Float32Array(NW);
/** Where the patch round (x, y) in A went in B: [dx, dy, how sure (0 to 1)]. */
export function flowAt(A, B, x, y) {
  let u = 0, v = 0, sure = 0;
  for (let l = A.length - 1; l >= 0; l--) {
    const s = 1 / (1 << l), a = A[l], b = B[l], cx = x * s, cy = y * s;
    if (l < A.length - 1) { u *= 2; v *= 2; }
    let xx = 0, xy = 0, yy = 0, k = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, k++) {
      I[k] = px(a, cx + i, cy + j);
      const gx = (GX[k] = (px(a, cx + i + 1, cy + j) - px(a, cx + i - 1, cy + j)) / 2), gy = (GY[k] = (px(a, cx + i, cy + j + 1) - px(a, cx + i, cy + j - 1)) / 2);
      xx += gx * gx; xy += gx * gy; yy += gy * gy;
    }
    const lo = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
    // A little damping: along a plain edge, where only sideways movement shows, it keeps the rest near zero.
    const e = 0.02 * (xx + yy) + 40, det = (xx + e) * (yy + e) - xy * xy;
    for (let it = 0; it < 7; it++) {
      let bx = 0, by = 0; k = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, k++) { const d = I[k] - px(b, cx + i + u, cy + j + v); bx += d * GX[k]; by += d * GY[k]; }
      const du = ((yy + e) * bx - xy * by) / det, dv = ((xx + e) * by - xy * bx) / det;
      u += du; v += dv;
      if (du * du + dv * dv < 1e-3) break;
    }
    if (l === 0) {
      let err = 0; k = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, k++) err += Math.abs(I[k] - px(b, cx + i + u, cy + j + v));
      sure = ((xx + yy) / (xx + yy + 1500)) * (0.3 + 0.7 * (lo / (lo + 300))) * Math.exp(-err / NW / 22);
    }
  }
  const far = Math.hypot(u, v), most = 0.12 * Math.max(A[0].w, A[0].h);
  return far > most || !isFinite(far) ? [0, 0, 0] : [u, v, sure];
}

/** The move, turn and stretch that best takes points p by displacements d, trusting each as much as its weight. */
function together(p, d, w) {
  let W = w.slice(), f = () => [0, 0];
  for (let it = 0; it < 4; it++) {
    let s = 0, mx = 0, my = 0, ux = 0, uy = 0;
    p.forEach((q, i) => { s += W[i]; mx += W[i] * q[0]; my += W[i] * q[1]; ux += W[i] * d[i][0]; uy += W[i] * d[i][1]; });
    if (s < 1e-3) return f;
    mx /= s; my /= s; ux /= s; uy /= s;
    let a = 0, b = 0, r = 0;
    p.forEach((q, i) => { const x = q[0] - mx, y = q[1] - my; a += W[i] * (x * (d[i][0] - ux) + y * (d[i][1] - uy)); b += W[i] * (x * (d[i][1] - uy) - y * (d[i][0] - ux)); r += W[i] * (x * x + y * y); });
    r += 200 * s; a /= r; b /= r; // damped: a short visible stretch shouldn't swing the rest about
    f = ([x, y]) => [ux + a * (x - mx) - b * (y - my), uy + b * (x - mx) + a * (y - my)];
    W = w.map((v, i) => { const [fx, fy] = f(p[i]); return v / (1 + ((d[i][0] - fx) ** 2 + (d[i][1] - fy) ** 2) / 4); });
  }
  return f;
}

/** How visible each curve point is: 0 where both control points beside it are hidden. */
export function seen(mark, n) {
  const c = mark.keys[Object.keys(mark.keys)[0]].length, hid = new Set(mark.hidden ?? []);
  return Array.from({ length: n }, (_, i) => { const a = Math.floor(i / PER) % c, b = (a + 1) % c, t = (i % PER) / PER; return (hid.has(a) ? 0 : 1 - t) + (hid.has(b) ? 0 : t); });
}

/**
 * Every frame's curve for one mark, in pixels: [frame][point][x, y]. pyr: each frame's pyramid. loop: the frames that
 * are kept, first to last, and whether the last leads back into the first (round). If it does, so does the mark: past
 * the last frame set by hand it's on its way to the first. Outside them it stays as it was at the nearer end.
 */
export function track(pyr, mark, loop) {
  const T = pyr.length, { w, h } = pyr[0][0], every = Object.keys(mark.keys).map(Number).sort((a, b) => a - b);
  const within = loop ? every.filter((k) => k >= loop.first && k <= loop.last) : [], keys = within.length ? within : every, [first, last] = within.length ? [loop.first, loop.last] : [0, T - 1], long = last - first + 1, round = !!within.length && loop.round && long > 1;
  // Set only on frames that aren't kept: it's followed to the nearer end of what is, and goes round from there. One that follows nothing has the whole clip to go on.
  if (loop?.round && !within.length && mark.moves !== 'still') { const f = every.some((k) => k < loop.first) ? loop.first : loop.last, there = controls(track(pyr, mark)[f], mark.closed); return track(pyr, { ...mark, keys: { [f]: there.map(([x, y]) => [x / w, y / h]) } }, loop); }
  const at = Object.fromEntries(keys.map((k) => [k, curve(mark.keys[k].map(([x, y]) => [x * w, y * h]), mark.closed)]));
  const n = at[keys[0]].length, vis = seen(mark, n), smooth = mark.closed;
  const step = (p, a, b) => {
    const m = p.map((q, i) => (vis[i] > 0.05 ? flowAt(pyr[a], pyr[b], q[0], q[1]) : [0, 0, 0])), wt = m.map((q, i) => q[2] * vis[i]);
    const f = together(p, m, wt), base = p.map(f);
    if (mark.moves === 'whole') return p.map((q, i) => [q[0] + base[i][0], q[1] + base[i][1]]);
    // What each part does beyond that, evened out along the line; it fades to nothing where there is nothing to see.
    // A point at odds with its neighbours is following noise, so it counts for less.
    const r = m.map((q, i) => [q[0] - base[i][0], q[1] - base[i][1]]), near = (i, j) => (smooth ? (i + j + n) % n : Math.max(0, Math.min(n - 1, i + j)));
    const mid = (v) => v.sort((a, b) => a - b)[v.length >> 1], span = Array.from({ length: 13 }, (_, j) => j - 6);
    const ok = r.map((q, i) => { const by = span.map((j) => near(i, j)).filter((k) => wt[k] > 0.05); if (by.length < 4) return wt[i] / 3; const x = mid(by.map((k) => r[k][0])), y = mid(by.map((k) => r[k][1])); return wt[i] / (1 + ((q[0] - x) ** 2 + (q[1] - y) ** 2) / 2); });
    const S = 6, out = [];
    for (let i = 0; i < n; i++) {
      let s = 0.25, x = 0, y = 0;
      for (let j = -12; j <= 12; j++) {
        const k = smooth ? (i + j + n) % n : i + j; if (k < 0 || k >= n) continue;
        const g = Math.exp((-j * j) / (2 * S * S)) * ok[k]; s += g; x += g * r[k][0]; y += g * r[k][1];
      }
      out.push([p[i][0] + base[i][0] + x / s, p[i][1] + base[i][1] + y / s]);
    }
    return out;
  };
  // How far each point has come from the last tracing is kept smooth along the line, so kinks can't build up. (Smoothing
  // the line itself would shrink it a little every frame.)
  const even = (p, from) => {
    const d = p.map((q, i) => [q[0] - from[i][0], q[1] - from[i][1]]), g = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06];
    return from.map((q, i) => { let x = 0, y = 0; for (let j = -3; j <= 3; j++) { const e = d[smooth ? (i + j + n) % n : Math.max(0, Math.min(n - 1, i + j))]; x += g[j + 3] * e[0]; y += g[j + 3] * e[1]; } return [q[0] + x, q[1] + y]; });
  };
  const frame = (i) => first + ((((i - first) % long) + long) % long), still = mark.moves === 'still';
  /** From one set by hand, so many frames on (d = 1) or back (d = -1). */
  const run = (k, d, far) => { const o = [at[frame(k)]]; for (let i = 1; i <= far; i++) o.push(still ? o[0] : even(step(o[i - 1], frame(k + d * (i - 1)), frame(k + d * i)), o[0])); return o; };
  const out = [];
  keys.forEach((k, i) => {
    const next = keys[i + 1] ?? (round ? keys[0] + long : null);
    if (next === null) return run(k, 1, last - k).forEach((p, j) => { out[k + j] = p; });
    // Between two, it's followed on from one and back from the other, and goes from the first to the second.
    const far = next - k, on = run(k, 1, far - 1), back = run(next, -1, far - 1);
    for (let j = 0; j < far; j++) { const t = j / far; out[frame(k + j)] = j ? on[j].map((p, q) => [p[0] * (1 - t) + back[far - j][q][0] * t, p[1] * (1 - t) + back[far - j][q][1] * t]) : at[k]; }
  });
  if (!round) run(keys[0], -1, keys[0] - first).forEach((p, j) => { out[keys[0] - j] = p; });
  return Array.from({ length: T }, (_, i) => out[Math.max(first, Math.min(last, i))]);
}
/** The control points of a curve. */
export const controls = (c, closed) => c.filter((_, i) => i % PER === 0 && (!closed || i < c.length));

/** Width and height of an outline, along its longest direction and across it. */
export function size(p) {
  let long = 0, dir = 0;
  const wide = (a) => { let lo = Infinity, hi = -Infinity; for (const [x, y] of p) { const t = x * Math.cos(a) + y * Math.sin(a); lo = Math.min(lo, t); hi = Math.max(hi, t); } return hi - lo; };
  for (let a = 0; a < Math.PI; a += Math.PI / 36) if (wide(a) > long) [long, dir] = [wide(a), a];
  return [long, wide(dir + Math.PI / 2)];
}
