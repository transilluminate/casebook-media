/** The pictures behind a link: choose a stack, choose a picture, then step to its neighbours for just the right slice. */
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { useId } from 'preact/hooks';
import type { Found, Picture, Series } from '../from/commons.ts';

/** This many of a stack are shown to choose from, spread from end to end: enough to see where to look. */
const SHOWN = 12;
export const spread = <T,>(all: T[], n = SHOWN) => (all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.round((i * (all.length - 1)) / (n - 1))]!));

export function Finder({ found, series, onSeries, onPick }: { found: Found; series: Series; onSeries: (s: Series) => void; onPick: (p: Picture) => void }) {
  const id = useId(), some = spread(series.pictures), all = some.length === series.pictures.length;
  return (
    <section class="finder" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} class="finder__title">{found.name}</h2>
      {found.series.length > 1 && <div><label class="label" for={`${id}-s`}>Series</label><select id={`${id}-s`} class="input" value={String(found.series.indexOf(series))} onChange={(e) => onSeries(found.series[Number(e.currentTarget.value)]!)}>{found.series.map((s, i) => <option key={i} value={String(i)}>{s.label} ({s.pictures.length})</option>)}</select></div>}
      <p class="quiet">{all ? `${some.length} picture${some.length === 1 ? '' : 's'}` : `Showing ${some.length} of ${series.pictures.length}`}{found.cut && ' (more not listed)'}</p>
      <ul class="finder__pictures">{some.map((p) => { const n = series.pictures.indexOf(p) + 1; return <li key={p.title}><button type="button" onClick={() => onPick(p)}>{/* The address goes last: Safari starts fetching the moment it has one. */}<img crossorigin="anonymous" referrerpolicy="no-referrer" loading="lazy" alt="" src={p.url} /><span>{all && p.name && !/^\d+$/.test(p.name) ? p.name : <><span class="visually-hidden">Picture </span>{n}</>}</span></button></li>; })}</ul>
    </section>
  );
}
export function Stepper({ series, at, onPick }: { series: Series; at: Picture; onPick: (p: Picture) => void }) {
  const i = series.pictures.indexOf(at), n = series.pictures.length; if (n < 2) return null;
  // Not disabled at the ends: a button that vanishes from under the keyboard loses your place.
  const go = (k: number) => { const p = series.pictures[i + k]; if (p) onPick(p); };
  return <div class="stepper" role="group" aria-label="Step through the pictures">
    <button type="button" class="button button--quiet button--small" aria-disabled={i === 0} onClick={() => go(-1)}><ChevronLeft size={18} aria-hidden="true" />Previous</button>
    <span aria-live="polite">{i + 1} of {n}</span>
    <button type="button" class="button button--quiet button--small" aria-disabled={i === n - 1} onClick={() => go(1)}>Next<ChevronRight size={18} aria-hidden="true" /></button>
  </div>;
}
