/** What's chosen: its label, how it looks, and where it belongs. */
import { slides } from 'casebook-core';
import { Copy, Droplet, DropletOff, Minus, MoveDown, MoveHorizontal, MoveLeft, MoveRight, MoveUp, Trash2 } from 'lucide-preact';
import { toChildArray, type ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { COLOURS, LINES, TISSUES, type Node, type Shape, type Style } from '../format/schema.ts';
import { all, isCombined, isGroup, labelled, pathTo, solid, wholeOf } from '../format/tree.ts';
import { eased, edged } from '../draw/bend.ts';
import { partOf } from '../draw/anatomy.ts';
import { TISSUE } from '../draw/svg.ts';

type Words = Partial<Pick<Node, 'label' | 'describe'>>;
/** Undefined takes it away, so it goes by what it's in, or its number. */
type Look = { [K in keyof Style | 'tissue']?: Node[K] | undefined };
interface Props {
  nodes: Node[]; marks: Node[]; palette: Record<NonNullable<Style['colour']>, string>; /** The colour it'd be if it weren't given one. */ auto: string; paper: boolean; /** Not a clip, or a trace. */ still: boolean; /** The drawn anatomy is showing. */ anatomy: boolean;
  warn: ((s: any) => string) | null; again: ((s: any) => Shape | null) | null;
  onWords: (w: Words) => void; onLook: (l: Look) => void; onShape: (s: Shape, key?: string) => void;
  /** Small, medium and large type. */ sizes: readonly number[];
  onInto: (id: string | null | 'new') => void; onShift: (by: -1 | 1) => void; onCopy: () => void; onDelete: () => void;
  /** What can be done to it, to the point that's chosen on it, and as the clip plays; and what's done with it last. */
  acts: { shape?: ComponentChildren; point?: ComponentChildren; moves?: ComponentChildren }; last: ComponentChildren;
}
/** Some of the settings, under a heading and a line of their own. Nothing at all if there are none. */
const Part = ({ name, children }: { name?: string; children?: ComponentChildren }) => (toChildArray(children).length ? <div class="part">{name && <h3>{name}</h3>}{children}</div> : null);
/** What it is, in a word: what there is to say of it is all in the settings below. */
const KINDS: Record<string, string> = { point: 'Point', box: 'Box', ellipse: 'Oval', area: 'Area', line: 'Line', text: 'Text', arrow: 'Arrow', beats: 'Beats' }, kindOf = (s: any) => (s.heads ? 'Arrow' : s.shape === 'outline' ? (s.closed ? 'Area' : 'Line') : KINDS[s.shape]!);
const NAMES = { yellow: 'Yellow', blue: 'Blue', pink: 'Pink', green: 'Green', orange: 'Orange', purple: 'Purple' }, OUTLINES = { solid: 'Solid', dashed: 'Dashed', dotted: 'Dotted', none: 'None' };

const ENDS = [[undefined, 'No arrowhead', Minus], ['start', 'Arrowhead at the start', MoveLeft], ['end', 'Arrowhead at the end', MoveRight], ['both', 'Arrowhead at both ends', MoveHorizontal]] as const;
const what = (n: Node) => (isCombined(n) ? 'Combined' : 'Group');

/** How a line looks, and none. */
const Stroke = ({ line }: { line: 'solid' | 'dashed' | 'dotted' }) => <svg width="26" height="16" viewBox="0 0 26 16" aria-hidden="true"><path d="M2 8H24" stroke="currentColor" stroke-width={line === 'dotted' ? 3 : 2.4} stroke-linecap={line === 'dashed' ? 'butt' : 'round'} stroke-dasharray={{ solid: undefined, dashed: '6 2.5', dotted: '0 5.5' }[line]} /></svg>;
const Slash = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M3.8 12.2L12.2 3.8" stroke="currentColor" stroke-width="1.6" /></svg>;

export function Details(p: Props) {
  const id = useId(), n = p.nodes.length === 1 ? p.nodes[0]! : null, s = n && !isGroup(n) ? (n as any) : null, way = pathTo(p.marks, p.nodes[0]!.id), over = way.slice(0, -1), beside = over.at(-1) && isGroup(over.at(-1)!) ? (over.at(-1) as any).children as Node[] : p.marks, place = n ? beside.indexOf(n) : -1;
  const same = <T,>(of: (n: Node) => T): T | undefined => { const v = of(p.nodes[0]!); return p.nodes.every((x) => of(x) === v) ? v : undefined; }, given = over.findLast((x) => x.fill !== undefined)?.fill ?? false;
  const shapes = p.nodes.flatMap((x) => all([x]).filter((y) => !isGroup(y))) as Shape[], closed = shapes.some((x) => ['box', 'area', 'ellipse'].includes(x.shape) || (x.shape === 'outline' && x.closed)), lined = closed || shapes.some((x) => x.shape === 'line' || x.shape === 'outline'), colour = same((x) => x.colour), fill = same((x) => x.fill) ?? given;
  const ids = new Set(p.nodes.flatMap((x) => all([x]).map((y) => y.id))), part = !!wholeOf(p.marks, p.nodes[0]!.id), can = p.nodes.every(solid), homes = all(p.marks).filter((x) => !ids.has(x.id) && (isCombined(x) ? can && p.still : !partOf(x) && !wholeOf(p.marks, x.id) && (isGroup(x) || labelled(x)))), name = n ? n.label?.trim() || (isGroup(n) ? what(n) : n.op === 'cut' ? 'cut-out' : '') : '', bends = p.still && s && (s.shape === 'area' || s.shape === 'line') && (s.points.length > 2 || s.handles), written = s?.shape === 'text', line = s && (s.shape === 'line' || (s.shape === 'outline' && !s.closed));
  const lentLine = over.findLast((x) => x.line !== undefined)?.line ?? 'solid', edge = same((x) => x.line ?? lentLine);
  const warning = s && p.warn?.(s), keys = s?.shape === 'outline' ? Object.keys(s.keys) : null, beats = s?.shape === 'beats', again = s && p.again?.(s);
  return (
    <section class="details details--parts" aria-label="Chosen">
      <div class="panel__head"><h2 class="details__what">{!n ? `${p.nodes.length} chosen` : s ? kindOf(s) : what(n)}</h2>
        <div class="details__tools">{n && beside.length > 1 && <><button type="button" class="tool" aria-label="Move up the list" title="Move up the list" disabled={place <= 0} onClick={() => p.onShift(-1)}><MoveUp size={16} aria-hidden="true" /></button><button type="button" class="tool" aria-label="Move down the list" title="Move down the list" disabled={place === beside.length - 1} onClick={() => p.onShift(1)}><MoveDown size={16} aria-hidden="true" /></button></>}
          <button type="button" class="tool" aria-label="Duplicate" title="Duplicate (⌘D)" onClick={p.onCopy}><Copy size={16} aria-hidden="true" /></button>
          <button type="button" class="tool" aria-label={`Delete ${name || (n ? 'this' : 'these')}`.trim()} title="Delete" onClick={p.onDelete}><Trash2 size={16} aria-hidden="true" /></button></div></div>
      {warning && <p class="details__warning">{warning}</p>}
      <Part>
        {/* A part looks like its whole and goes by its label: a name is only to find it by. */}
        {written && <div class="details__row"><label for="mark-text">Text</label><textarea id="mark-text" class="input" rows={1} value={s.text} onInput={(e) => p.onShape({ ...s, text: e.currentTarget.value }, `text ${s.id}`)} onBlur={() => { if (!s.text.trim()) p.onDelete(); }} /></div>}
        {/* Text speaks for itself, so it's not asked for a label. */}
        {n && !(written && !labelled(n)) && <><div class="details__row"><label for="mark-label">{part ? 'Name' : 'Label'}</label><input id="mark-label" class="input" value={n.label ?? ''} onInput={(e) => p.onWords({ label: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector<HTMLElement>('.stage__sheet')?.focus({ preventScroll: true }); } }} /></div>
          {!part && <div class="details__row"><label for="mark-describe">What to notice</label><textarea id="mark-describe" class="input" rows={2} value={n.describe ?? ''} onInput={(e) => p.onWords({ describe: e.currentTarget.value })} /></div>}</>}
        <div class="details__row"><label for={`${id}-i`}>Group</label><select id={`${id}-i`} class="input input--small" value={over.at(-1)?.id ?? ''} onChange={(e) => p.onInto(e.currentTarget.value === '+' ? 'new' : e.currentTarget.value || null)}>
          <option value="">None</option>{homes.map((x) => <option key={x.id} value={x.id}>{'\u2003'.repeat(pathTo(p.marks, x.id).length - 1)}{x.label?.trim() || what(x)}</option>)}{!part && <option value="+">New group</option>}</select></div>
      </Part>
      <Part name="Look">
        {written && <div class="details__row"><strong aria-hidden="true">Size</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Size">{['Small', 'Medium', 'Large'].map((name, i) => <button key={name} type="button" class="tool" aria-pressed={Math.abs(s.size - p.sizes[i]!) < 0.001} onClick={() => p.onShape({ ...s, size: Math.round(p.sizes[i]! * 1e4) / 1e4 })}>{name}</button>)}</span></div>}
        {!part && <div class="details__row"><strong aria-hidden="true">Colour</strong><div class="swatches"><div role="radiogroup" aria-label="Colour">
          <label class="swatch swatch--auto" title="Auto"><input type="radio" aria-label="Auto" name={`${id}-c`} checked={p.nodes.every((x) => !x.colour)} onChange={() => p.onLook({ colour: undefined })} /><span style={{ background: p.auto, color: p.paper ? '#fff' : '#1d1b18' }}>A</span></label>
          {COLOURS.map((c) => { const what = c === 'plain' ? (p.paper ? 'Grey' : 'White') : NAMES[c]; return <label key={c} class="swatch" title={what}><input type="radio" name={`${id}-c`} aria-label={what} checked={colour === c} onChange={() => p.onLook({ colour: c })} /><span style={{ background: p.palette[c] }} /></label>; })}
        </div></div></div>}
        {/* Pressed again, or set to what its group has, it goes back to going by that. */}
        {!part && lined && <div class="details__row"><strong aria-hidden="true">Line</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Line">{LINES.filter((l) => l !== 'none' || (closed && !p.paper)).map((l) => <button key={l} type="button" class="tool" aria-label={OUTLINES[l]} title={OUTLINES[l]} aria-pressed={edge === l} onClick={() => p.onLook({ line: l === lentLine ? undefined : l, ...(l === 'none' && !fill && { fill: true }) })}>{l === 'none' ? <Slash /> : <Stroke line={l} />}</button>)}</span></div>}
        {line && <div class="details__row"><strong aria-hidden="true">Ends</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Ends">{ENDS.map(([id, name, Icon]) => <button key={name} type="button" class="tool" aria-label={name} title={name} aria-pressed={s.heads === id} onClick={() => { const { heads: _, ...rest } = s; p.onShape(id ? { ...rest, heads: id } : rest); }}><Icon size={18} aria-hidden="true" /></button>)}</span></div>}
        {!part && closed && <div class="details__row"><strong aria-hidden="true">Fill</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Fill">{[false, true].map((on) => <button key={String(on)} type="button" class="tool" aria-pressed={fill === on} onClick={() => p.onLook({ fill: on === given ? undefined : on, ...(!on && edge === 'none' && { line: lentLine === 'none' ? 'solid' : undefined }) })}>{on ? <Droplet size={16} fill="currentColor" aria-hidden="true" /> : <DropletOff size={16} aria-hidden="true" />}{on ? 'Tinted' : 'None'}</button>)}</span></div>}
        {p.anatomy && n && <div class="details__row"><label for={`${id}-t`}>Tissue</label><select id={`${id}-t`} class="input input--small" value={n.tissue ?? ''} onChange={(e) => p.onLook({ tissue: (e.currentTarget.value || undefined) as Node['tissue'] })}><option value="">Auto</option>{TISSUES.map((t) => <option key={t} value={t}>{TISSUE[t]![0]}</option>)}</select></div>}
      </Part>
      <Part name="Shape">
        {p.acts.shape}
        {beats && <label class="option"><input type="checkbox" checked={!!s.gaps} onChange={() => { const { gaps, ...rest } = s; p.onShape(gaps ? rest : { ...rest, gaps: true }); }} />Show the time between beats</label>}
        {again && <button type="button" class="link-button" onClick={() => p.onShape(again)}>Find the beats again</button>}
        {bends && <div class="details__row"><strong aria-hidden="true">Edge</strong><span class="ops ops--fill slides" ref={slides} role="group" aria-label="Edge">{[true, false].map((on) => <button key={String(on)} type="button" class="tool" aria-pressed={!!s.smooth === on} onClick={() => p.onShape(edged(s, on))}>{on ? 'Curved' : 'Straight'}</button>)}</span></div>}
        {bends && <div class="details__row"><span class="cells"><button type="button" class="tool" onClick={() => p.onShape(eased(s, s.shape === 'area'))}>Smooth out</button></span></div>}
      </Part>
      <Part name="This point">{p.acts.point}</Part>
      <Part name="Movement">{p.acts.moves}</Part>
      <Part>{p.last}</Part>
    </section>
  );
}
