/**
 * Reads PhysioNet's own recording format (WFDB): a header (.hea), samples (.dat, format 212 or 16) and beat-by-beat
 * notes (.atr). Plain bytes in, plain numbers out: fetching is someone else's job.
 */
export interface Header { name: string; rate: number; samples: number; signals: { file: string; format: number; gain: number; zero: number; name: string }[] }
/** A note at a time in seconds: `code` is WFDB's symbol (N, V, [ …), `text` anything written with it, e.g. "(VF". */
export interface Note { at: number; code: string; text: string }

export function readHeader(text: string): Header {
  const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const [name, n, rate, samples] = lines[0]!.split(/\s+/);
  const signals = lines.slice(1, 1 + Number(n)).map((l) => {
    const [file, format, gain, , adcZero, , , , ...rest] = l.split(/\s+/);
    // "200(1024)/mV": counts a millivolt, and the count that means 0 mV (the converter's own zero if not given).
    const g = /^([\d.]+)(?:\((-?\d+)\))?(?:\/(\S+))?/.exec(gain ?? '');
    if (g?.[3] && g[3] !== 'mV') throw new Error(`${name}: measured in ${g[3]}, not mV`);
    return { file: file!, format: parseInt(format!, 10), gain: Number(g?.[1]) || 200, zero: Number(g?.[2] ?? adcZero ?? 0), name: rest.join(' ') || 'ECG' };
  });
  return { name: name!.split('/')[0]!, rate: Number(rate!.split('/')[0]), samples: Number(samples), signals };
}

/** Every signal from `from` to `to` seconds, in whole microvolts. All signals must share one .dat, as these sets' do. */
export function readSamples(h: Header, dat: Uint8Array, from: number, to: number): number[][] {
  const n = h.signals.length, format = h.signals[0]!.format;
  if (h.signals.some((s) => s.format !== format || s.file !== h.signals[0]!.file)) throw new Error(`${h.name}: signals in more than one file or format`);
  const at = (i: number) => {
    if (format === 16) { const v = dat[i * 2]! | (dat[i * 2 + 1]! << 8); return v > 32767 ? v - 65536 : v; }
    if (format !== 212) throw new Error(`${h.name}: format ${format} is not one this reads (212 or 16)`);
    // Two 12-bit samples in three bytes.
    const b = (i >> 1) * 3, v = i % 2 ? ((dat[b + 1]! & 0xf0) << 4) | dat[b + 2]! : ((dat[b + 1]! & 0x0f) << 8) | dat[b]!;
    return v > 2047 ? v - 4096 : v;
  };
  const a = Math.round(from * h.rate), z = Math.min(Math.round(to * h.rate), h.samples);
  return h.signals.map((s, k) => Array.from({ length: Math.max(0, z - a) }, (_, i) => Math.round(((at((a + i) * n + k) - s.zero) / s.gain) * 1000)));
}

const CODES: Record<number, string> = { 1: 'N', 2: 'L', 3: 'R', 4: 'a', 5: 'V', 6: 'F', 7: 'J', 8: 'A', 9: 'S', 10: 'E', 11: 'j', 12: '/', 13: 'Q', 14: '~', 16: '|', 22: '"', 28: '+', 31: '!', 32: '[', 33: ']', 34: 'e', 37: 'x', 38: 'f' };
export function readNotes(atr: Uint8Array, rate: number): Note[] {
  const out: Note[] = [], word = (i: number) => (atr[i] ?? 0) | ((atr[i + 1] ?? 0) << 8);
  let t = 0;
  for (let i = 0; i + 1 < atr.length; ) {
    const w = word(i), code = w >> 10, by = w & 1023;
    i += 2;
    if (!code && !by) break;
    if (code === 59) { t += (word(i) << 16) | word(i + 2); i += 4; } // a long gap
    else if (code === 63) { const last = out.at(-1); if (last) last.text = String.fromCharCode(...atr.subarray(i, i + by)).replace(/\0.*$/s, ''); i += by + (by % 2); }
    else if (code < 60) { t += by; out.push({ at: t / rate, code: CODES[code] ?? `#${code}`, text: '' }); }
  }
  return out;
}
