/** Bring in a picture: from a link, where there's an open copy to be had, or copied from its page and pasted here. */
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Search } from 'lucide-preact';
import type { Licence } from '../format/licences.ts';
import type { Item } from '../format/schema.ts';
import { detailsOf, findPictures, readLink, type Found, type Picture, type Series } from '../from/commons.ts';
import { SITES, missing, pictureSize, siteOf, type Brought } from '../from/sources.ts';
import { addPicture } from './data.ts';
import { hands, type Adding } from './drive.ts';
import { Finder, Stepper } from './Finder.tsx';

/** As big as a page needs: a large scan is redrawn smaller, and anything but PNG or JPEG becomes one. */
const MOST = 1600, HEAVY = 800 * 1024;
async function ready(blob: Blob): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  const bytes = new Uint8Array(await blob.arrayBuffer()), is = pictureSize(bytes);
  if (is && Math.max(is.width, is.height) <= MOST && bytes.length <= HEAVY) return { bytes, type: is.type === 'png' ? 'image/png' : 'image/jpeg' };
  const b = await createImageBitmap(blob), s = Math.min(1, MOST / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * s), height: Math.round(b.height * s) }), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
  const out = await new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('it couldn’t be read'))), 'image/jpeg', 0.92));
  return { bytes: new Uint8Array(await out.arrayBuffer()), type: 'image/jpeg' };
}

export function Add({ onAdded }: { onAdded: (i: Item) => void }) {
  const [b, setB] = useState<Brought>({ site: '', url: '', ref: '', author: '', licence: 'CC BY-NC-SA 3.0', title: '', alt: '' }), [pic, setPic] = useState<{ bytes: Uint8Array<ArrayBuffer>; src: string } | null>(null), [over, setOver] = useState(false), [clean, setClean] = useState(false), [message, setMessage] = useState(''), [link, setLink] = useState(''), [found, setFound] = useState<Found | null>(null), [series, setSeries] = useState<Series | null>(null), [picked, setPicked] = useState<Picture | null>(null), [news, setNews] = useState(''), [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  const turn = useRef(0), words = useRef({ title: '', alt: '' }), latest = useRef(b); latest.current = b;
  const id = useId(), file = useRef<HTMLInputElement>(null), site = SITES.find((s) => s.id === b.site), set = (w: Partial<Brought>) => { setB((x) => ({ ...x, ...w })); setMessage(''); };
  const choose = (s: string) => { const next = SITES.find((x) => x.id === s)!; set({ site: s, licence: next.licences.includes(b.licence) ? b.licence : next.licences[0]! }); };
  const take = async (blob: Blob | null | undefined) => {
    if (!blob) return void setMessage('No picture copied. Right-click it and choose Copy image.');
    try { const r = await ready(blob); setPic((was) => { if (was) URL.revokeObjectURL(was.src); return { bytes: r.bytes, src: URL.createObjectURL(new Blob([r.bytes], { type: r.type })) }; }); setClean(false); setMessage(''); return true; } catch { setMessage('Couldn’t read that picture. Try saving it, then choosing the file.'); }
  };
  useEffect(() => {
    // Pasted anywhere on the page: a picture is the picture, an address is its page. Words go where they were pasted.
    const paste = (e: ClipboardEvent) => {
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/')), text = e.clipboardData?.getData('text/plain').trim() ?? '', into = (e.target as HTMLElement).closest('input, textarea');
      if (image) { e.preventDefault(); byHand(image); } else if (!into && siteOf(text)) { e.preventDefault(); setLink(text); void look(text); } else if (!into) void take(null);
    };
    addEventListener('paste', paste); return () => removeEventListener('paste', paste);
  });
  const address = (url: string) => { const s = siteOf(url), known = s && s.id !== 'elsewhere'; set({ url }); if (s && (known || !b.site || b.site === 'own')) choose(s.id); };
  /** Their own picture: whatever was being looked for no longer matters. */
  const byHand = (blob: Blob | undefined) => { turn.current++; if (picked) { setPicked(null); set({ url: '', site: '', author: '', ref: '', says: '', copy: undefined }); } setFound(null); setNews(''); void take(blob); };
  const look = async (text = link) => {
    const mine = ++turn.current, at = text.trim(), where = readLink(at); setFound(null); setPicked(null);
    if (!siteOf(at)) return setNews('That isn’t a web address.');
    address(at); if (pic && !picked) return setNews('');
    if (pic) setPic(null);
    if (!where) return setNews('Can’t search that site. Paste the picture below instead.');
    if (where.by === 'none') return setNews(`${where.why}.`);
    setNews('Looking…');
    try {
      const f = await findPictures(where); if (mine !== turn.current) return;
      const s = f.series.find((x) => x.pictures.some((p) => p.title === f.at)) ?? f.series[0]!, n = f.series.reduce((t, x) => t + x.pictures.length, 0); setFound(f); setSeries(s);
      const only = f.at ? s.pictures.find((p) => p.title === f.at)! : n === 1 ? s.pictures[0]! : null;
      if (only) await pick(only, f); else setNews(`${n} pictures.`);
    } catch (e) { if (mine === turn.current) setNews(`${(e as Error).message}.`); }
  };
  const pick = async (p: Picture, f = found!) => {
    const mine = ++turn.current; setPicked(p); setNews('Loading…');
    try {
      const [blob, d] = await Promise.all([fetch(p.url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then((r) => { if (!r.ok) throw new Error('it wouldn’t download'); return r.blob(); }), detailsOf(f.wiki, p.title)]);
      if (mine !== turn.current) return; if (!(await take(blob)) || mine !== turn.current) return;
      // Words someone has written are theirs: only what was suggested is replaced.
      const was = latest.current, keep = (k: 'title' | 'alt') => (was[k] && was[k] !== words.current[k] ? was[k] : d[k]);
      set({ ...d, title: keep('title'), alt: keep('alt') }); words.current = { title: d.title, alt: d.alt };
      setNews('');
    } catch (e) { if (mine === turn.current) { setPicked(null); setPic(null); setNews(`${(e as Error).message}.`); } }
  };
  // Said once someone has tried to add it, then only while it's true.
  const need: Record<string, string | undefined> = { ...(!pic && { pic: 'Required' }), ...(pic && !clean && { clean: 'Required' }), ...missing(b) }, wrong = tried ? need : {}, form = useRef<HTMLFormElement>(null);
  // For an assistant: it can look something up and fill this in. Confirming it, and adding it, are for a person.
  const hand = useRef<Adding>(null!); hand.current = { news, found, picked: picked?.title ?? null, src: pic?.src ?? null, missing: Object.keys(need).filter((k) => k !== 'clean'), words: { title: b.title, alt: b.alt }, look: async (to) => { setLink(to); await look(to); }, pick: async (title) => { const p = found?.series.flatMap((s) => s.pictures).find((x) => x.title === title); if (p) await pick(p); }, set };
  useEffect(() => { hands.adding = hand; return () => { if (hands.adding === hand) hands.adding = null; }; }, []);
  const add = async () => {
    if (Object.keys(need).length) { setTried(true); setTimeout(() => form.current?.querySelector<HTMLElement>('[data-wrong]')?.focus()); return; }
    setBusy(true);
    try { let s = ''; for (let i = 0; i < pic!.bytes.length; i += 32768) s += String.fromCharCode(...pic!.bytes.subarray(i, i + 32768)); onAdded(await addPicture(b, btoa(s))); } catch (e) { setMessage(`Not added: ${(e as Error).message}.`); setBusy(false); }
  };
  const Star = <span class="star" aria-hidden="true"> *</span>;
  /** What a field is told when it's wrong, and what's said under it. */
  const bad = (k: string) => (wrong[k] ? { 'data-wrong': '', 'aria-invalid': true as const, 'aria-describedby': `${id}-${k}-why` } : {}), why = (k: string) => wrong[k] && <p id={`${id}-${k}-why`} class="field__wrong">{wrong[k]}</p>;
  return (
    <>
      <h1 class="visually-hidden">Add a picture</h1>
      <form class="find" onSubmit={(e) => { e.preventDefault(); void look(); }}>
        <div><label class="label" for={`${id}-k`}>Link</label><input id={`${id}-k`} class="input" type="url" placeholder="https://radiopaedia.org/cases/…" value={link} onInput={(e) => setLink(e.currentTarget.value)} onPaste={(e) => { const t = e.clipboardData?.getData('text/plain').trim() ?? ''; if (siteOf(t) && !e.clipboardData?.files.length) { e.preventDefault(); setLink(t); void look(t); } }} /></div>
        <button type="submit" class="button"><Search size={18} aria-hidden="true" />Find</button>
      </form>
      <p class="find__news" role="status" aria-label="Looking for pictures">{news}</p>
      <form ref={form} class="add" noValidate onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div>
          {found && !picked && series ? <Finder found={found} series={series} onSeries={setSeries} onPick={(p) => void pick(p)} /> : <>
          {picked && series && <div class="add__under add__under--top"><Stepper series={series} at={picked} onPick={(p) => void pick(p)} />{found && found.series.reduce((t, s) => t + s.pictures.length, 0) > 1 && <button type="button" class="link-button" onClick={() => { turn.current++; setPicked(null); setPic(null); setNews(''); }}>All pictures</button>}</div>}
          <div class={`add__drop${over ? ' add__drop--over' : ''}${pic ? ' add__drop--full' : ''}${wrong['pic'] ? ' add__drop--wrong' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); byHand([...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'))); }}>
            {pic ? <img src={pic.src} alt="The picture you added" /> : <><p>Paste or drop a picture here</p><button type="button" class="button button--quiet" {...(wrong['pic'] && { 'data-wrong': '', 'aria-describedby': `${id}-pic-why` })} onClick={() => file.current!.click()}>Choose a file</button></>}
          </div>
          <input ref={file} type="file" accept="image/*" hidden aria-label="Picture file" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) byHand(f); }} />
          {pic && !picked && <div class="add__under"><button type="button" class="link-button" onClick={() => file.current!.click()}>Choose another file</button></div>}
          {pic && <label class={`option${wrong['clean'] ? ' option--wrong' : ''}`}><input type="checkbox" required checked={clean} {...bad('clean')} onChange={() => setClean(!clean)} />I confirm this image contains no patient-identifiable information{Star}</label>}{why('clean')}
          </>}{why('pic')}
        </div>
        <div class="add__fields">
          <div><label class="label" for={`${id}-u`}>Source URL{Star}</label><input id={`${id}-u`} required {...bad('url')} class="input" type="url" placeholder="https://radiopaedia.org/cases/…" value={b.url} onInput={(e) => address(e.currentTarget.value)} />{why('url')}</div>
          <div><label class="label" for={`${id}-s`}>Source{Star}</label><select id={`${id}-s`} required {...bad('site')} class="input" value={b.site} onChange={(e) => choose(e.currentTarget.value)}><option value="" disabled>Choose…</option>{SITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{why('site')}</div>
          <div><label class="label" for={`${id}-a`}>Author{Star}</label><input id={`${id}-a`} required {...bad('author')} class="input" value={b.author} onInput={(e) => set({ author: e.currentTarget.value })} placeholder={picked ? 'Not stated at source' : ''} />{why('author')}</div>
          {site?.ref && <div><label class="label" for={`${id}-r`}>{site.ref.label}{Star}</label><input id={`${id}-r`} class="input" inputMode="numeric" required {...bad('ref')} value={b.ref} onInput={(e) => set({ ref: e.currentTarget.value })} />{why('ref')}</div>}
          <div><label class="label" for={`${id}-l`}>Licence{Star}</label><select id={`${id}-l`} required {...bad('licence')} class="input" value={b.licence} disabled={site?.licences.length === 1} onChange={(e) => set({ licence: e.currentTarget.value as Licence })}>{(site ?? SITES[0]!).licences.map((l) => <option key={l}>{l}</option>)}</select>{why('licence')}</div>
          <div><label class="label" for={`${id}-t`}>Title{Star}</label><input id={`${id}-t`} required {...bad('title')} class="input" placeholder="e.g. Chest X-ray, front on" value={b.title} onInput={(e) => set({ title: e.currentTarget.value })} />{why('title')}</div>
          <div><label class="label" for={`${id}-d`}>Interpretation <span class="quiet label__also">(also the alt text)</span>{Star}</label><textarea id={`${id}-d`} class="input" rows={3} required {...bad('alt')} value={b.alt} onInput={(e) => set({ alt: e.currentTarget.value })} />{why('alt')}</div>
          <div class="row-of"><button type="submit" class="button" disabled={busy}>Add</button><p role="alert" class="error">{message}</p></div>
        </div>
      </form>
    </>
  );
}
