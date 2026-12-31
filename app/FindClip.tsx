/** Finds an ultrasound clip in The POCUS Atlas: by part of the body and words, each playing as it will be marked up. */
import { ArrowLeft, ArrowRight, Pause, PenLine, Play } from 'lucide-preact';
import { GifReader } from 'omggif';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { decode } from '../draw/gif.js';
import type { Item } from '../format/schema.ts';
import type { Answer } from '../from/atlas.ts';
import { addClip, clipAnswer, clipBytes } from './data.ts';

/** Kept while the page is open, so coming back from marking one up is coming back to the same place. */
const last = { topic: 'Heart: normal', words: '', at: null as string | null };

export function FindClip({ onAdded }: { onAdded: (i: Item) => void }) {
  const [error, setError] = useState(''), [ask, setAsk] = useState({ topic: last.topic, words: last.words }), [answer, setAnswer] = useState<Answer | null>(null), [at, setAt] = useState<string | null>(last.at), [who, setWho] = useState(''), [wants, setWants] = useState(false), [busy, setBusy] = useState(false), turn = useRef(0), mouse = useRef(false);
  const oops = (e: Error) => setError(`${e.message}.`);
  // A moment for someone to finish typing.
  useEffect(() => { const mine = ++turn.current, id = setTimeout(() => { setError(''); clipAnswer(ask.topic, ask.words, 0).then((a) => { if (mine !== turn.current) return; setAnswer(a); setAt((was) => (a.clips.some((c) => c.id === was) ? was : (a.clips[0]?.id ?? null))); }, (e) => mine === turn.current && oops(e)); }, 250); Object.assign(last, ask); return () => clearTimeout(id); }, [ask]);
  const i = answer?.clips.findIndex((c) => c.id === at) ?? -1, clip = answer?.clips[i];
  useEffect(() => { last.at = at; setWho(clip?.author ?? ''); setWants(false); setError(''); }, [clip?.id]);
  const more = async () => { const mine = turn.current, a = await clipAnswer(ask.topic, ask.words, answer!.clips.length); if (mine === turn.current) setAnswer((was) => ({ ...a, clips: [...was!.clips, ...a.clips] })); return a.clips; };
  const step = async (by: number) => { if (!answer) return; const next = answer.clips[i + by] ?? (by > 0 && answer.clips.length < answer.total ? (await more().catch((e) => { oops(e); return []; }))[0] : undefined); if (next) setAt(next.id); };
  // As in Find an ECG: down or right for the next, up or left for the one before. Not while typing.
  const keys = useRef(step); keys.current = step;
  useEffect(() => { const k = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!by || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea') || document.querySelector('dialog[open]')) return; e.preventDefault(); void keys.current(by); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { const l = list.current, b = l?.querySelector<HTMLElement>('[aria-current]'); if (!l || !b) return; const [p, q] = [l.getBoundingClientRect(), b.getBoundingClientRect()]; l.scrollTop += Math.min(0, q.top - p.top - 4) + Math.max(0, q.bottom - p.bottom + 4); l.scrollLeft += Math.min(0, q.left - p.left - 4) + Math.max(0, q.right - p.right + 4); }, [at, answer]);
  const use = async () => { if (clip!.here) { location.hash = clip!.here; return; } if (!who.trim()) { setWants(true); document.getElementById('clip-who')?.focus(); return; } setBusy(true); try { onAdded(await addClip(clip!.id, who)); } catch (e) { oops(e as Error); setBusy(false); } };
  return (
    <>
      <h1 class="visually-hidden">Find a clip</h1>
      <form class="ecg-ask" onSubmit={(e) => e.preventDefault()}>
        <div class="ecg-ask__shows"><label class="label" for="clip-topic">Part</label><select id="clip-topic" class="input" value={ask.topic} onPointerDown={() => { mouse.current = true; }} onKeyDown={() => { mouse.current = false; }}
          onChange={(e) => { setAsk({ ...ask, topic: e.currentTarget.value }); if (mouse.current) e.currentTarget.blur(); }}><option value="">Anything</option>{(answer?.topics ?? (ask.topic ? [{ name: ask.topic, count: 0 }] : [])).map((t) => <option key={t.name} value={t.name}>{t.name}{t.count ? ` (${t.count})` : ''}</option>)}</select></div>
        <div class="ecg-ask__shows"><label class="label" for="clip-words">Words</label><input id="clip-words" class="input" type="search" placeholder="e.g. PLAX, effusion" value={ask.words} onInput={(e) => setAsk({ ...ask, words: e.currentTarget.value })} /></div>
      </form>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="ecg-find ecg-find--clips">
        <section aria-labelledby="clips-found">
          <h2 id="clips-found" aria-live="polite">{answer ? `${answer.total.toLocaleString('en-GB')} clip${answer.total === 1 ? '' : 's'}` : 'Looking…'}</h2>
          <ol ref={list} class="ecg-find__list">{answer?.clips.map((c) => <li key={c.id}><button type="button" aria-current={c.id === at ? 'true' : undefined} onClick={() => setAt(c.id)}><strong>{c.title}</strong>{(!ask.topic || c.here) && <span>{[!ask.topic && c.topic, c.here && 'in library'].filter(Boolean).join(' · ')}</span>}</button></li>)}</ol>
          {answer && answer.clips.length < answer.total && <button type="button" class="button button--quiet button--small" onClick={() => void more().catch(oops)}>Show more</button>}
        </section>
        <section class="ecg-find__one" aria-label="The chosen clip">
          {clip ? <>
            <div class="titled"><h2>{clip.title}</h2><div class="row-of">
              <button type="button" class="button button--quiet button--small" aria-disabled={i === 0} onClick={() => void step(-1)}><ArrowLeft size={16} aria-hidden="true" />Previous</button>
              <button type="button" class="button button--quiet button--small" aria-disabled={i + 1 >= answer!.total} onClick={() => void step(1)}>Next<ArrowRight size={16} aria-hidden="true" /></button>
              <button type="button" class="button button--small" disabled={busy} onClick={() => void use()}><PenLine size={16} aria-hidden="true" />{clip.here ? 'Open' : busy ? 'Adding…' : 'Mark up'}</button></div></div>
            <Player key={clip.id} id={clip.id} name={clip.title} />
            {clip.says && <p>{clip.says}</p>}
            {!clip.here && <div class="ecg-find__who"><label class="label" for="clip-who">Contributor{wants && !who.trim() && <strong class="needed"> Required</strong>}</label><input id="clip-who" class={`input${wants && !who.trim() ? ' input--wrong' : ''}`} value={who} maxLength={200} aria-invalid={wants && !who.trim()} onInput={(e) => setWho(e.currentTarget.value)} /></div>}
            <p class="quiet">CC BY-NC 4.0 · <a href={clip.page} target="_blank" rel="noreferrer">Its page on The POCUS Atlas</a></p>
          </> : answer && <p class="quiet">Nothing matches.</p>}
        </section>
      </div>
      <p class="credit">Clips by their contributors, <a href="https://www.thepocusatlas.com/">The POCUS Atlas</a>, <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>: not for commercial use.</p>
    </>
  );
}

/** Plays till it's paused. For anyone who's asked for less movement, it waits to be played. */
function Player({ id, name }: { id: string; name: string }) {
  const [clip, setClip] = useState<ReturnType<typeof decode> | null>(null), [wrong, setWrong] = useState(''), [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches), canvas = useRef<HTMLCanvasElement>(null), f = useRef(0);
  // Not till someone's stopped on it, so going quickly down the list doesn't fetch them all.
  useEffect(() => { let off = false; const t = setTimeout(() => clipBytes(id).then((b) => { if (!off) setClip(decode(GifReader, b)); }).catch((e: Error) => !off && setWrong(`${e.message}.`)), 250); return () => { off = true; clearTimeout(t); }; }, []);
  // Stopped as it's told to: later, and one more frame could slip in after Pause.
  useLayoutEffect(() => {
    if (!clip) return; const g = canvas.current!.getContext('2d')!, draw = () => g.putImageData(new ImageData(clip.frames[f.current]! as Uint8ClampedArray<ArrayBuffer>, clip.w, clip.h), 0, 0); draw(); if (!playing) return;
    let at = performance.now(), id = requestAnimationFrame(function next(now) { if (now - at >= 1000 / clip.fps) { at = now; f.current = (f.current + 1) % clip.frames.length; draw(); } id = requestAnimationFrame(next); }); return () => cancelAnimationFrame(id);
  }, [clip, playing]);
  if (!clip) return <div class="ecg-find__clip ecg-find__clip--wait"><p class={wrong ? 'error' : 'quiet'} role={wrong ? 'alert' : undefined}>{wrong || 'Loading…'}</p></div>;
  return <div class="ecg-find__clip"><canvas ref={canvas} width={clip.w} height={clip.h} role="img" aria-label={name} /><button type="button" class="tool" onClick={() => setPlaying(!playing)}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{playing ? 'Pause' : 'Play'}</button></div>;
}
