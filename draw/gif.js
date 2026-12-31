/** A GIF's frames, each as it looks on screen. omggif (MIT) does the unpacking. */
export function decode(GifReader, bytes) {
  const r = new GifReader(bytes), n = r.numFrames(), w = r.width, h = r.height, frames = [], delays = [];
  let shown = new Uint8ClampedArray(w * h * 4), took = 0;
  for (let i = 3; i < shown.length; i += 4) shown[i] = 255;
  for (let i = 0; i < n; i++) {
    const f = r.frameInfo(i), before = f.disposal === 3 ? shown.slice() : null;
    r.decodeAndBlitFrameRGBA(i, shown);
    frames.push(shown.slice()); took += f.delay || 10; delays.push(f.delay || 10);
    if (f.disposal === 2) for (let y = f.y; y < f.y + f.height; y++) for (let x = f.x; x < f.x + f.width; x++) { const k = (y * w + x) * 4; shown[k] = shown[k + 1] = shown[k + 2] = 0; }
    else if (before) shown = before;
  }
  return { w, h, frames, delays, fps: Math.round((1000 * n) / took) / 10 };
}
/** And back again, going round for ever. Each frame has up to 256 colours of its own: as many as a GIF can, so one that came from a GIF loses nothing. */
export function encode(GifWriter, { w, h, frames, delays }) {
  const out = new Uint8Array(Math.ceil(w * h * frames.length * 1.5) + frames.length * 1200 + 2000), g = new GifWriter(out, w, h, { loop: 0 });
  frames.forEach((d, f) => {
    // More than that, and those nearest alike are put together, by letting go of the finest differences.
    for (let bits = 0; ; bits++) {
      const seen = new Map(), at = new Uint8Array(w * h); let ok = true;
      for (let i = 0; i < w * h; i++) { const c = (d[i * 4] >> bits << bits << 16) | (d[i * 4 + 1] >> bits << bits << 8) | (d[i * 4 + 2] >> bits << bits); let k = seen.get(c); if (k === undefined) { if (seen.size === 256) { ok = false; break; } seen.set(c, (k = seen.size)); } at[i] = k; }
      if (!ok) continue; const palette = [...seen.keys()]; while (palette.length < 2 || palette.length & (palette.length - 1)) palette.push(0);
      g.addFrame(0, 0, w, h, at, { palette, delay: delays[f] }); break;
    }
  });
  return out.slice(0, g.end());
}
