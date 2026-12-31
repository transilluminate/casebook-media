/** Finds an ECG in PTB-XL: by what it shows and what the machine measured, each drawn as it will be marked up. */
import { ArrowLeft, ArrowRight, PenLine } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { drawSignal, layoutsOf } from '../draw/signal.ts';
import type { Item, Signal } from '../format/schema.ts';
import type { Answer, Shown, Statement } from '../from/ptbxl.ts';
import { addEcg, ecgAnswer, ecgSignal, ecgStatements } from './data.ts';
import { Report } from './Report.tsx';

const RANGES = [['rate', 'Rate', '/min'], ['pr', 'PR', 'ms'], ['qrs', 'QRS', 'ms'], ['qtc', 'QTc', 'ms']] as const;
const KINDS = [['rhythm', 'Rhythm'], ['diagnosis', 'Diagnosis'], ['shape', 'Shape']] as const;
const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), ageOf = (e: Shown) => (e.age === null ? '' : e.age >= 300 ? '90+' : String(e.age));
/** Kept while the page is open, so coming back from marking one up is coming back to the same place. */
const last = { code: 'AFIB', ranges: {} as Record<string, string>, human: true, certain: true, clean: true, at: null as number | null };

export function FindEcg({ onAdded }: { onAdded: (i: Item) => void }) {
  const [statements, setStatements] = useState<Statement[] | null>(null), [error, setError] = useState(''), [ask, setAsk] = useState({ ...last }), [answer, setAnswer] = useState<Answer | null>(null), [at, setAt] = useState<number | null>(last.at), [signal, setSignal] = useState<{ id: number; signal: Signal } | null>(null), [busy, setBusy] = useState(false), turn = useRef(0);
  const oops = (e: Error) => setError(`${e.message}.`), set = (w: Partial<typeof ask>) => setAsk((a) => ({ ...a, ...w }));
  const query = (from: number) => new URLSearchParams({ code: ask.code, human: ask.human ? '1' : '', certain: ask.certain ? '1' : '', clean: ask.clean ? '1' : '', from: String(from), ...Object.fromEntries(RANGES.flatMap(([k]) => { const [lo, hi] = [ask.ranges[`${k}-from`] ?? '', ask.ranges[`${k}-to`] ?? '']; return lo || hi ? [[k, `${lo}-${hi}`]] : []; })) });
  useEffect(() => { ecgStatements().then(setStatements, oops); }, []);
  // A moment for someone to finish typing a number.
  useEffect(() => { const mine = ++turn.current, id = setTimeout(() => { setError(''); ecgAnswer(query(0)).then((a) => { if (mine !== turn.current) return; setAnswer(a); setAt((was) => (a.ecgs.some((e) => e.id === was) ? was : (a.ecgs[0]?.id ?? null))); }, (e) => mine === turn.current && oops(e)); }, 250); Object.assign(last, ask); return () => clearTimeout(id); }, [ask]);
  const i = answer?.ecgs.findIndex((e) => e.id === at) ?? -1, ecg = answer?.ecgs[i];
  useEffect(() => {
    last.at = at; if (at === null) return; let off = false;
    ecgSignal(at).then((s) => { if (off) return; setSignal({ id: at, signal: s }); answer?.ecgs.slice(i + 1, i + 3).forEach((e) => void ecgSignal(e.id).catch(() => undefined)); }, (e) => !off && oops(e)); return () => { off = true; };
  }, [at]);
  const more = async () => { const mine = turn.current, a = await ecgAnswer(query(answer!.ecgs.length)); if (mine === turn.current) setAnswer((was) => ({ ...a, ecgs: [...was!.ecgs, ...a.ecgs] })); return a.ecgs; };
  const step = async (by: number) => { if (!answer) return; const next = answer.ecgs[i + by] ?? (by > 0 && answer.ecgs.length < answer.total ? (await more().catch((e) => { oops(e); return []; }))[0] : undefined); if (next) setAt(next.id); };
  // Down or right for the next, up or left for the one before, as in Casebook's picker. Not while typing.
  const keys = useRef(step); keys.current = step;
  useEffect(() => { const k = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!by || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]), select, textarea') || document.querySelector('dialog[open]')) return; e.preventDefault(); void keys.current(by); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  // The list keeps up, without moving the page.
  const list = useRef<HTMLOListElement>(null), mouse = useRef(false);
  useEffect(() => { const l = list.current, b = l?.querySelector<HTMLElement>('[aria-current]'); if (!l || !b) return; const [p, q] = [l.getBoundingClientRect(), b.getBoundingClientRect()]; l.scrollTop += Math.min(0, q.top - p.top - 4) + Math.max(0, q.bottom - p.bottom + 4); l.scrollLeft += Math.min(0, q.left - p.left - 4) + Math.max(0, q.right - p.right + 4); }, [at, answer]);
  const use = async () => { if (ecg?.here) { location.hash = ecg.here; return; } setBusy(true); try { onAdded(await addEcg(at!)); } catch (e) { oops(e as Error); setBusy(false); } };
  const name = (c: string) => big(statements?.find((s) => s.code === c)?.name ?? c), m = ecg?.measures;
  const measured = m ? ([['Rate', m.rate, '/min'], ['PR', m.pr, ' ms'], ['QRS', m.qrs, ' ms'], ['QT', m.qt, ' ms'], ['QTc', m.qtc, ' ms']] as const).filter(([, v]) => v !== null).map(([k, v, u]) => `${k} ${v}${u}`).join(' · ') : '';
  return (
    <>
      <h1 class="visually-hidden">Find an ECG</h1>
      <form class="ecg-ask" onSubmit={(e) => e.preventDefault()}>
        <div class="ecg-ask__shows"><label class="label" for="shows">Finding</label><select id="shows" class="input" value={ask.code} onPointerDown={() => { mouse.current = true; }} onKeyDown={() => { mouse.current = false; }}
          // Chosen with the mouse, the arrow keys go back to the list. With the keyboard they're still choosing.
          onChange={(e) => { set({ code: e.currentTarget.value }); if (mouse.current) e.currentTarget.blur(); }}><option value="">Anything</option>{KINDS.map(([k, n]) => <optgroup key={k} label={n}>{statements?.filter((s) => s.kind === k).sort((a, b) => b.count - a.count).map((s) => <option key={s.code} value={s.code}>{big(s.name)} ({s.count.toLocaleString('en-GB')})</option>)}</optgroup>)}</select></div>
        {RANGES.map(([k, n, unit]) => <fieldset key={k} class="field"><legend>{n} <span class="quiet">{unit}</span></legend><div class="ecg-ask__range">{(['from', 'to'] as const).map((end) => <input key={end} class="input" inputMode="numeric" placeholder={end} aria-label={`${n} ${end}`} value={ask.ranges[`${k}-${end}`] ?? ''} onInput={(e) => set({ ranges: { ...ask.ranges, [`${k}-${end}`]: e.currentTarget.value.replace(/\D/g, '').slice(0, 4) } })} />)}</div></fieldset>)}
        <div class="ecg-ask__only">{([['human', 'Human-checked'], ['certain', 'Certain'], ['clean', 'Clean trace']] as const).map(([k, n]) => <label key={k} class="option"><input type="checkbox" checked={ask[k]} onChange={() => set({ [k]: !ask[k] })} />{n}</label>)}</div>
      </form>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="ecg-find">
        <section aria-labelledby="ecg-found">
          <h2 id="ecg-found" aria-live="polite">{answer ? `${answer.total.toLocaleString('en-GB')} ECG${answer.total === 1 ? '' : 's'}` : 'Looking…'}</h2>
          <ol ref={list} class="ecg-find__list">{answer?.ecgs.map((e) => <li key={e.id}><button type="button" aria-current={e.id === at ? 'true' : undefined} onClick={() => setAt(e.id)}><strong>{e.id}</strong><span>{ageOf(e)}{e.sex}{e.measures?.rate ? ` · ${e.measures.rate}/min` : ''}{e.here ? ' · in library' : ''}</span></button></li>)}</ol>
          {answer && answer.ecgs.length < answer.total && <button type="button" class="button button--quiet button--small" onClick={() => void more().catch(oops)}>Show more</button>}
        </section>
        <section class="ecg-find__one" aria-label="The chosen ECG">
          {ecg ? <>
            <div class="titled"><h2>ECG {ecg.id}</h2><div class="row-of">
              <button type="button" class="button button--quiet button--small" aria-disabled={i === 0} onClick={() => void step(-1)}><ArrowLeft size={16} aria-hidden="true" />Previous</button>
              <button type="button" class="button button--quiet button--small" aria-disabled={i + 1 >= answer!.total} onClick={() => void step(1)}>Next<ArrowRight size={16} aria-hidden="true" /></button>
              <button type="button" class="button button--small" disabled={busy} onClick={() => void use()}><PenLine size={16} aria-hidden="true" />{ecg.here ? 'Open' : busy ? 'Adding…' : 'Mark up'}</button></div></div>
            {signal?.id === ecg.id ? <div class="ecg-find__trace" dangerouslySetInnerHTML={{ __html: drawSignal({ alt: `12-lead ECG ${ecg.id}`, media: { file: 'signal.json', sha256: '', rate: signal.signal.rate, seconds: 10, leads: Object.keys(signal.signal.leads) }, marks: [] }, signal.signal, layoutsOf(Object.keys(signal.signal.leads))[0]!.layout, false) }} /> : <div class="ecg-find__trace ecg-find__trace--wait"><p class="quiet">Loading…</p></div>}
            <p><strong>{Object.entries(ecg.says).sort(([a], [b]) => Number(b === ask.code) - Number(a === ask.code)).map(([c, n]) => `${name(c)}${n > 0 && n < 100 ? ` (${n}% likely)` : ''}`).join(' · ')}</strong></p>
            <p class="quiet">{[ecg.sex === 'F' ? 'Woman' : ecg.sex === 'M' ? 'Man' : '', ageOf(ecg)].filter(Boolean).join(', ')}{ecg.human ? '' : ' · not human-checked'}{measured && <><br />{measured}</>}{ecg.report && <><br /><Report of={ecg.report} /></>}</p>
          </> : answer && <p class="quiet">Nothing matches.</p>}
        </section>
      </div>
      <p class="credit">Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T. <a href="https://doi.org/10.13026/kfzx-aw45">PTB-XL</a> 1.0.3, PhysioNet, 2022. Measurements: Strodthoff N, Mehari T, Nagel C, et al. <a href="https://doi.org/10.13026/g6h6-7g88">PTB-XL+</a> 1.0.1, PhysioNet, 2023. Both <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
    </>
  );
}
