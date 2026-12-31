/** The page's side of the models that suggest outlines: what state each is in, and asking them. */
import type { Found } from '../draw/anatomy.ts';
import type { Edge } from '../draw/mask.ts';
import type { Model, State } from './models.ts';
import type { Ask, Reply } from './trace.worker.ts';

/** absent: not on this machine yet. getting: on its way. waking: being loaded. */
export type Stage = 'unasked' | 'absent' | 'getting' | 'waking' | 'ready' | 'failed';
export interface Status { stage: Stage; got: number; total: number; error: string }
export interface Seen { key: string; aspect: number; picture: () => Promise<ImageBitmap> }

/** runs: which worker this is, counting up, so a model can tell whether it's the one it was loaded in. */
let worker: Worker | null = null, n = 0, runs = 0, cpu = false;
const waiting = new Map<number, [(r: any) => void, (e: Error) => void]>();
function ask<T extends Reply>(a: Ask, move: Transferable[] = []): Promise<T> {
  worker ??= Object.assign(new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' }), {
    onmessage: ({ data }: MessageEvent) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w?.[1](new Error(data.error)); else w?.[0](data.reply); },
    onerror: () => { waiting.forEach(([, no]) => no(new Error('it couldn’t start in this browser'))); waiting.clear(); },
  });
  return new Promise((ok, no) => { waiting.set(++n, [ok, no]); worker!.postMessage({ id: n, ask: a }, move); });
}
/**
 * Once a graphics chip has let go of something half way through, nothing left on it can be trusted, and Safari has been
 * seen to do it. So everything starts afresh without it: slower, but it works.
 */
function restart() { worker?.terminate(); worker = null; runs++; cpu = true; taken.clear(); const had = [...waiting.values()]; waiting.clear(); had.forEach(([, no]) => no(new Error('started again'))); }
/** Does something with a model, and if that fails, does it again after a fresh start. What went wrong is for the console: it means nothing to anyone else. */
async function steady<T>(h: Helper, work: () => Promise<T>): Promise<T> {
  await h.here(); const was = runs;
  try { return await work(); } catch (e) { console.warn('Casebook Media:', (e as Error).message); if (was === runs) { if (cpu) throw e; restart(); } await h.here(); return work(); }
}

/** One model: finding out whether it's here, fetching it if someone says so, and waking it. */
class Helper {
  status: Status = { stage: 'unasked', got: 0, total: 0, error: '' };
  which: Model; private choose: () => Promise<Model>; private load: (m: Model) => Promise<unknown>; private told = new Set<(s: Status) => void>();
  constructor(which: Model, load: (m: Model) => Promise<unknown>, choose = async () => which) { this.which = which; this.load = load; this.choose = choose; }
  set(s: Partial<Status>) { this.status = { ...this.status, ...s }; this.told.forEach((f) => f(this.status)); }
  now = () => this.status;
  listen = (f: (s: Status) => void) => { this.told.add(f); f(this.status); return () => void this.told.delete(f); };
  private server = async (method = 'GET'): Promise<State> => (await fetch(`/__trace/${this.which}`, { method, headers: { 'x-casebook-media': '1' } })).json();
  start = async () => {
    if (this.status.stage !== 'unasked' && this.status.stage !== 'failed') return;
    this.set({ stage: 'waking', error: '' });
    try { this.which = await this.choose(); const s = await this.server(); if (s.ready) await this.wake(); else if (s.getting) await this.follow(); else this.set({ stage: 'absent', got: 0, total: s.total }); }
    catch (e) { this.set({ stage: 'failed', error: (e as Error).message }); }
  };
  download = async () => {
    try { const s = await this.server('POST'); this.set({ stage: 'getting', got: s.got, total: s.total, error: '' }); await this.follow(); } catch { this.set({ stage: 'absent', error: 'Casebook Media itself has stopped answering' }); }
  };
  /** Started if it hasn't been, and waited for. Whether it's ready: not if it has yet to be downloaded. */
  awake = async (): Promise<boolean> => { await this.start(); for (;;) { const s = this.status.stage; if (s === 'ready') return true; if (s === 'absent' || s === 'failed') return false; await new Promise<void>((ok) => { const f = () => { if (this.status.stage !== s) { this.told.delete(f); ok(); } }; this.told.add(f); }); } };
  private async follow(): Promise<void> {
    for (;;) {
      const s = await this.server(); if (s.ready) return this.wake();
      if (!s.getting) return this.set({ stage: 'absent', got: 0, total: s.total, error: s.error || 'it stopped' });
      this.set({ stage: 'getting', got: s.got, total: s.total }); await new Promise((ok) => setTimeout(ok, 300));
    }
  }
  private in = -1; private waking: Promise<void> | null = null;
  private async wake(): Promise<void> {
    this.set({ stage: 'waking' }); const was = runs;
    try { await this.load(this.which); this.in = was; this.set({ stage: 'ready' }); }
    catch (e) { console.warn('Casebook Media:', (e as Error).message); if (cpu && was === runs) return this.set({ stage: 'failed' }); if (was === runs) restart(); await this.again(); }
  }
  /** Loads it anew after a fresh start: the lighter one, where the bigger needs the graphics chip, if that's been downloaded. */
  private async again() {
    if (this.which === 'full') this.which = 'light';
    const s = await this.server(); if (s.ready) await this.wake(); else this.set({ stage: 'absent', got: 0, total: s.total, error: 'this computer’s graphics can’t run the bigger one. The lighter one is slower, but works' });
  }
  /** Sees that it's loaded where it'll be used. */
  async here() {
    if (this.status.stage === 'ready' && this.in === runs) return;
    await (this.waking ??= this.again().finally(() => { this.waking = null; }));
    if (this.now().stage !== 'ready') throw new Error('it isn’t loaded');
  }
}

const taken = new Map<string, Promise<unknown>>();
export const tracing = new Helper('light', async (m) => { taken.clear(); await ask({ kind: 'load', size: m as 'full' | 'light' }); }, async () => (cpu ? 'light' : (await ask<{ size: 'full' | 'light' }>({ kind: 'size' })).size));
function take(s: Seen) {
  let p = taken.get(s.key);
  if (!p) { p = s.picture().then((picture) => ask({ kind: 'see', key: s.key, picture }, [picture])); taken.set(s.key, p); p.catch(() => { if (taken.get(s.key) === p) taken.delete(s.key); }); while (taken.size > 5) taken.delete(taken.keys().next().value!); }
  return p;
}
/** Takes in a picture ahead of time, so the first box isn't kept waiting. */
export const see = (s: Seen) => steady(tracing, () => take(s));
/** Outlines of what's in a box, likeliest first. Box and outlines are fractions of the picture given. plain: points alone, with no handles. */
export const trace = (s: Seen, box: [number, number, number, number], plain: boolean): Promise<Edge[]> => steady(tracing, async () => { await take(s); return (await ask<{ edges: Edge[] }>({ kind: 'trace', key: s.key, box, aspect: s.aspect, plain })).edges; });

export const naming = new Helper('xray', () => ask({ kind: 'loadXray', cpu }));
/** What the X-ray model can name on a picture, in fractions of it. */
export function nameParts(s: Seen): Promise<Found[]> {
  let p = named.get(s.key); if (p) return p;
  p = steady(naming, async () => { const picture = await s.picture(); return (await ask<{ found: Found[] }>({ kind: 'name', picture }, [picture])).found; }); named.set(s.key, p); p.catch(() => named.delete(s.key)); return p;
}
/** What was found on each picture, kept while the page is open: it won't change. */
const named = new Map<string, Promise<Found[]>>();
