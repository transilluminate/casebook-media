/** The library, or the one item the address names (#ecg-af-fast). */
import { Dialog, SettingsFields, slides } from 'casebook-core';
import { Activity, Film, ImagePlus, Images, Settings as Cog } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Item } from '../format/schema.ts';
import { DEMO, listItems } from './data.ts';
import { hands } from './drive.ts';
import { Add } from './Add.tsx';
import { FindClip } from './FindClip.tsx';
import { FindEcg } from './FindEcg.tsx';
import { Editor } from './Editor.tsx';
import { Library } from './Library.tsx';
import { Logo } from './Logo.tsx';
import { settings } from './settings.ts';

export function App() {
  const [items, setItems] = useState<Item[] | null>(null), [error, setError] = useState(''), [at, setAt] = useState(location.hash.slice(1));
  /** Whether the library has been opened yet. */
  const been = useRef(false);
  useEffect(() => {
    listItems().then(setItems, (e: Error) => setError(e.message));
    const move = () => { setAt(location.hash.slice(1)); scrollTo(0, 0); };
    addEventListener('hashchange', move);
    return () => removeEventListener('hashchange', move);
  }, []);
  const item = items?.find((i) => i.id === at), added = (i: Item) => { setItems((all) => (all!.some((x) => x.id === i.id) ? all : [...all!, i])); location.hash = i.id; };
  const hand = useRef({ added }); hand.current = { added }; hands.library = hand;
  useEffect(() => { document.title = item ? `${item.title} · Casebook Media` : at === 'ecg' ? 'Find an ECG · Casebook Media' : at === 'clip' ? 'Find a clip · Casebook Media' : at === 'add' ? 'Add a picture · Casebook Media' : 'Casebook Media'; }, [item?.title, at]);
  if (item) return <Editor key={item.id} start={item} onSaved={(n) => setItems((all) => all!.map((i) => (i.id === n.id ? n : i)))} />;
  const elsewhere = !DEMO && ['add', 'ecg', 'clip'].includes(at); if (!elsewhere) been.current = true;
  return (
    <div class="page">
      <Bar at={at} />
      <main class="page__main">
        {error ? <p class="error" role="alert">Couldn’t open the library: {error}.</p> : items ? (at === 'add' && !DEMO ? <Add onAdded={added} /> : at === 'ecg' && !DEMO ? <FindEcg onAdded={added} /> : at === 'clip' && !DEMO ? <FindClip onAdded={added} /> : null) : <p class="quiet">Opening the library…</p>}
        {/* Kept while another page is open: drawing it all again would hold up the way back. */}
        {!error && items && been.current && <div hidden={elsewhere}><Library items={items} onDeleted={(id) => setItems((all) => all!.filter((i) => i.id !== id))} /></div>}
        {DEMO && <p class="quiet demo-note">This is a demo: what you change stays in this browser. The full tool also finds ECGs and clips, traces, and names the anatomy on X-rays. <a href="https://github.com/transilluminate/casebook-media">Get it on GitHub</a></p>}
      </main>
    </div>
  );
}

/** Where there is to go. */
const PAGES: [string, string, typeof Images][] = [['', 'Library', Images], ['ecg', 'Find an ECG', Activity], ['clip', 'Find a clip', Film], ['add', 'Add a picture', ImagePlus]];
/** The top of every page, the same height on each: the way home, then the other pages, or inside an item its tools; and the reader's settings. */
export function Bar({ at, inside, children }: { at?: string; inside?: boolean; children?: ComponentChildren }) {
  const [open, setOpen] = useState(false), { shortcuts } = settings.use();
  return (
    <header class="bar">
      <a class="wordmark" href="#" {...(!inside && { 'aria-label': 'Casebook Media: the library' })} title={inside ? 'Back to the library' : undefined}><Logo size={28} /><span>{inside ? 'Library' : 'Casebook Media'}</span></a>
      {!inside && !DEMO && <nav class="bar__pages slides slides--line" ref={slides} aria-label="Pages">{PAGES.map(([to, name, Icon]) => <a key={to} href={`#${to}`} aria-current={(PAGES.some(([p]) => p === at) ? at : '') === to ? 'page' : undefined}><Icon size={18} aria-hidden="true" /><span>{name}</span></a>)}</nav>}
      {children}
      <button type="button" class="icon-button bar__settings" aria-label="Settings" title="Settings" onClick={() => setOpen(true)}><Cog size={20} aria-hidden="true" /></button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Settings"><SettingsFields settings={settings}><label class="option"><input type="checkbox" checked={shortcuts} onChange={(e) => settings.update({ shortcuts: e.currentTarget.checked })} />Single-key shortcuts</label></SettingsFields></Dialog>
    </header>
  );
}
