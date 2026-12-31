/** What the panel shows while nothing's chosen: the words that go with an item, who has checked it, and what the source says it is. */
import { Copy } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LICENCES } from '../format/licences.ts';
import type { Item } from '../format/schema.ts';
import { drawn } from '../format/tree.ts';
import type { Place } from '../to/casebook.ts';
import { whyNot } from '../to/learners.ts';
import { casebookPlaces, tagOf } from './data.ts';
import { KIND } from './Library.tsx';
import { Report } from './Report.tsx';

export function About({ item, dirty, onWords, onPut, say }: { item: Item; dirty: boolean; onWords: (w: Partial<Item>, key: string) => void; onPut: () => Promise<Place>; say: (words: string) => void }) {
  const [by, setBy] = useState(''), shapes = drawn(item.marks).filter((d) => !d.of), bare = shapes.filter((d) => d.n === null && d.shape.shape !== 'text').length, report = item.source.site === 'ptb-xl' && /^(.*?)\s*(?:Its report, as written|Report): (.+)$/s.exec(item.source.says ?? '');
  return (
    <section class="about" aria-labelledby="about-title">
      <div class="panel__head"><h2 id="about-title">About this {item.kind === 'signal' ? 'ECG' : KIND[item.kind].toLowerCase()}</h2></div>
      <p class="credit">{item.credit.map((c, i) => (c.url ? <a key={i} href={c.url}>{c.text}</a> : c.text))}, <a href={LICENCES[item.licence].url}>{item.licence}</a>{LICENCES[item.licence].nonCommercial ? ' (non-commercial)' : ''}{shapes.length ? '; marks added' : ''}.</p>
      <div><label class="label" for="title">Title</label><input id="title" class="input" value={item.title} onInput={(e) => onWords({ title: e.currentTarget.value }, 'title')} /></div>
      <div><label class="label" for="alt">{item.kind === 'signal' ? 'Alt text' : <>Interpretation <span class="quiet label__also">(also the alt text)</span></>}</label><textarea id="alt" class="input" rows={2} value={item.alt} onInput={(e) => onWords({ alt: e.currentTarget.value }, 'alt')} /></div>
      {bare > 0 && <p>{bare === 1 ? 'One shape has' : `${bare} shapes have`} no label, so a screen reader can’t say what {bare === 1 ? 'it is' : 'they are'}.</p>}
      {item.checked ? <p>Marks checked by {item.checked.by}, {item.checked.on}. <button type="button" class="link-button" onClick={() => onWords({ checked: null }, '')}>Undo that</button></p>
        : <div><label class="label" for="by">Marks checked by</label><div class="about__check"><input id="by" class="input" value={by} onInput={(e) => setBy(e.currentTarget.value)} /><button type="button" class="button button--quiet" disabled={!by.trim()} onClick={() => onWords({ checked: { by: by.trim(), on: new Date().toLocaleDateString('sv') } }, '')}>Checked</button></div></div>}
      {item.source.says && item.source.says !== item.alt && <details><summary>Source description</summary><p class="about__says">{report ? <>{report[1]}<br /><Report of={report[2]!} /></> : item.source.says}</p></details>}
      <InCasebook item={item} dirty={dirty} onPut={onPut} say={say} />
    </section>
  );
}

/** Whether Casebook has it, and putting it there. Nothing at all if there's no Casebook on this computer. */
function InCasebook({ item, dirty, onPut, say }: { item: Item; dirty: boolean; onPut: () => Promise<Place>; say: (words: string) => void }) {
  const [place, setPlace] = useState<Place | null | undefined>(undefined), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), putting = useRef(false), no = whyNot(item);
  // Any change makes Casebook's the older one. It's looked up again once that's saved, in case it was only undone.
  useEffect(() => { if (dirty) { setPlace((p) => p && (p.is === 'same' ? { ...p, is: 'older' } : p)); return; } let off = false; casebookPlaces().then((all) => { if (!off && !putting.current) setPlace(all ? all[item.id] ?? null : undefined); }, () => undefined); return () => { off = true; }; }, [item.id, dirty]);
  if (place === undefined) return null;
  const put = async () => { setBusy(putting.current = true); setWrong(''); try { setPlace(await onPut()); say(place ? 'Casebook is up to date.' : 'It’s in Casebook.'); } catch (e) { const m = (e as Error).message; setWrong(`${m[0]!.toUpperCase()}${m.slice(1)}.`); } setBusy(putting.current = false); };
  const tag = place && tagOf(item, place), copy = () => navigator.clipboard.writeText(tag!).then(() => say('Copied.'), () => say('This browser wouldn’t let the page copy.'));
  return (
    <section class="in-casebook" aria-labelledby="in-casebook">
      <h3 id="in-casebook">Casebook</h3>
      {place ? <p>{place.cases.length > 1 ? `Used in ${place.cases.length} cases` : place.cases.length ? <>Used in <strong>{place.cases[0]}</strong></> : 'In no case yet'}{place.is === 'same' ? '. Up to date.' : '.'}</p> : no && <p>{no}.</p>}
      {place && place.cases.length > 1 && <ul class="in-casebook__cases">{place.cases.map((c) => <li key={c}>{c}</li>)}</ul>}
      {tag && <p class="in-casebook__tag"><code>{tag}</code><button type="button" class="icon-button" aria-label="Copy the line that shows it in a case" title="Copy the line that shows it in a case" onClick={copy}><Copy size={16} aria-hidden="true" /></button></p>}
      {place?.is === 'its own' && !no && <p>Casebook has words and marks of its own for this. Updating replaces them.</p>}
      {!no && (!place || place.is !== 'same') && <button type="button" class="button button--quiet" disabled={busy} onClick={put}>{busy ? 'Just a moment…' : place ? 'Update Casebook' : 'Put in Casebook'}</button>}
      {wrong && <p class="error" role="alert">{wrong}</p>}
    </section>
  );
}
