/** Everything here, by what it is and what its licence allows. */
import { Dialog, Segmented } from 'casebook-core';
import { GifReader } from 'omggif';
import { decode } from '../draw/gif.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LICENCES } from '../format/licences.ts';
import type { Item, Signal } from '../format/schema.ts';
import { all, labelsOf } from '../format/tree.ts';
import { drawSignal, layoutsOf } from '../draw/signal.ts';
import { Trash2 } from 'lucide-preact';
import type { Place } from '../to/casebook.ts';
import { DEMO, casebookPlaces, deleteItem, fileUrl, loadBytes, loadSignal, pictureUrl } from './data.ts';
import { drafts } from './Editor.tsx';

export const KIND = { image: 'Image', clip: 'Clip', signal: 'ECG' } as const;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function Library({ items, onDeleted }: { items: Item[]; onDeleted: (id: string) => void }) {
  const [places, setPlaces] = useState<Record<string, Place> | null>(null), [going, setGoing] = useState<Item | null>(null), [gone, setGone] = useState(''), count = useRef<HTMLParagraphElement>(null);
  useEffect(() => { let off = false; casebookPlaces().then((p) => { if (!off) setPlaces(p); }, (e: Error) => console.warn('Casebook Media:', e.message)); return () => { off = true; }; }, []);
  const [kind, setKind] = useState<Item['kind'] | 'all'>('all'), [words, setWords] = useState(''), [open, setOpen] = useState(false);
  // The button that was pressed has gone with it. This comes after the dialog has closed, and tried to go back there.
  useEffect(() => { if (gone) count.current?.focus(); }, [gone, items.length]);
  const shown = useMemo(() => items.filter((i) => (kind === 'all' || i.kind === kind) && (!open || !LICENCES[i.licence].nonCommercial)
    && words.toLowerCase().split(/\s+/).every((w) => `${i.title} ${i.alt} ${i.source.says ?? ''} ${i.source.author} ${all(i.marks).map((m) => m.label ?? '').join(' ')}`.toLowerCase().includes(w))), [items, kind, words, open]);
  return (
    <>
      <h1 class="visually-hidden">Library</h1>
      <form class="filters" onSubmit={(e) => e.preventDefault()}>
        <div class="filters__search"><label class="label" for="find">Find</label><input id="find" class="input" type="search" placeholder="e.g. fibrillation, aorta" value={words} onInput={(e) => { setWords(e.currentTarget.value); setGone(''); }} /></div>
        <fieldset class="field"><legend>Show</legend>
          <Segmented name="kind" of={(['all', 'signal', 'image', 'clip'] as const).map((k) => [k, k === 'all' ? 'Everything' : `${KIND[k]}s`])} value={kind} onChange={setKind} />
        </fieldset>
        <label class="option"><input type="checkbox" checked={open} onChange={() => setOpen(!open)} />Commercial use allowed</label>
      </form>
      <p class="found" ref={count} tabIndex={-1} aria-live="polite">{gone && `Deleted “${gone}”. `}{plural(shown.length, 'item')}</p>
      <ul class="cards">
        {/* Those that don't match are only hidden: drawing their pictures again would hold the page up. */}
        {items.map((i) => { const m = labelsOf(i), there = places?.[i.id]; return (
          <li key={i.id} hidden={!shown.includes(i)}><a class="card" href={`#${i.id}`}>
            <span class={`card__picture card__picture--${i.kind}${i.kind === 'signal' && i.media.leads.length === 12 ? ' card__picture--twelve' : ''}`}><Thumb item={i} /></span>
            <span class="card__words">
              <strong class="card__title">{i.title}</strong>
              <span class="card__meta">{KIND[i.kind]} · {m.length ? plural(m.length, 'label') : 'no labels'}{m.length ? (i.checked ? ' · checked' : ' · not checked') : ''}{drafts.has(i.id) ? ' · unsaved changes' : ''}</span>
              <span class="card__meta">{i.licence}</span>
              {there && <span class="card__meta">{there.cases.length ? <>Used in Casebook: <strong>{there.cases.join(', ')}</strong></> : 'In Casebook, not used yet'}</span>}
            </span>
          </a>{!DEMO && <button type="button" class="icon-button card__delete" aria-label={`Delete ${i.title}`} title="Delete" onClick={() => setGoing(i)}><Trash2 size={18} aria-hidden="true" /></button>}</li>); })}
      </ul>
      {!shown.length && <p class="quiet">Nothing matches.</p>}
      <Dialog open={!!going} onClose={() => setGoing(null)} title={going && places?.[going.id]?.cases.length ? 'This one’s in use' : 'Delete it?'}>
        {going && <Delete item={going} place={places?.[going.id]} onCancel={() => setGoing(null)} onDone={() => { drafts.delete(going.id); setGone(going.title); setGoing(null); onDeleted(going.id); }} />}
      </Dialog>
    </>
  );
}

/** Asks first, since nothing brings it back. One a case shows can't go. */
function Delete({ item, place, onCancel, onDone }: { item: Item; place: Place | undefined; onCancel: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), n = labelsOf(item).length;
  if (place?.cases.length) return <><p><strong>{item.title}</strong> can’t be deleted while Casebook uses it. Take it out of {place.cases.length > 1 ? 'these cases' : 'this case'} first:</p><ul>{place.cases.map((c) => <li key={c}>{c}</li>)}</ul><div class="panel__go"><button type="button" class="button button--quiet" onClick={onCancel}>Close</button></div></>;
  return (
    <>
      <p><strong>{item.title}</strong>{n ? ` and its ${plural(n, 'label')}` : ''} will go for good. This can’t be undone.{place && ' Casebook keeps its own copy.'}</p>
      {wrong && <p class="error" role="alert">Couldn’t delete it: {wrong}.</p>}
      <div class="panel__go">
        <button type="button" class="button button--danger" disabled={busy} onClick={() => { setBusy(true); deleteItem(item.id).then(onDone, (e: Error) => { setWrong(e.message); setBusy(false); }); }}>Delete</button>
        <button type="button" class="button button--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
}

function Thumb({ item }: { item: Item }) {
  const [signal, setSignal] = useState<Signal | null>(null);
  useEffect(() => { if (item.kind === 'signal') void loadSignal(item).then(setSignal, () => undefined); }, [item]);
  if (item.kind === 'signal') return signal ? <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawSignal(item, signal, layoutsOf(item.media.leads)[0]!.layout, false) }} /> : null;
  if (item.kind === 'image') {
    const { width: W, height: H } = item.media, c = item.view?.crop; return c ? <svg viewBox={`${c[0] * W} ${c[1] * H} ${c[2] * W} ${c[3] * H}`} aria-hidden="true"><image href={pictureUrl(item)} width={W} height={H} /></svg> : <img src={pictureUrl(item)} alt="" />;
  }
  // The first frame that plays: a page of moving pictures is a lot to look at.
  const s = item.derived?.sheet, f = item.view?.trim?.[0] ?? 0; if (!s) return <Still item={item} f={f} />; const down = Math.ceil(item.media.frames / s.cols), part = (n: number, of: number) => `${of > 1 ? (100 * n) / (of - 1) : 0}%`;
  return <span class="card__frame" style={{ aspectRatio: `${s.w} / ${s.h}`, backgroundImage: `url(${fileUrl(item.id, s.file)})`, backgroundSize: `${s.cols * 100}% auto`, backgroundPosition: `${part(f % s.cols, s.cols)} ${part(Math.floor(f / s.cols), down)}` }} />;
}
/** From the clip itself, where there's no sheet of its frames. */
function Still({ item, f }: { item: Extract<Item, { kind: 'clip' }>; f: number }) {
  const canvas = useRef<HTMLCanvasElement>(null), { width: w, height: h } = item.media;
  useEffect(() => { let off = false; void loadBytes(item).then((b) => { if (off || !canvas.current) return; const d = new ImageData(w, h); if (f) d.data.set(decode(GifReader, b).frames[f]!); else new GifReader(b).decodeAndBlitFrameRGBA(0, d.data); canvas.current.getContext('2d')!.putImageData(d, 0, 0); }, () => undefined); return () => { off = true; }; }, [item.id, f]);
  return <canvas ref={canvas} class="card__frame" width={w} height={h} style={{ aspectRatio: `${w} / ${h}` }} aria-hidden="true" />;
}
