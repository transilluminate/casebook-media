/** Everything marked, as a tree, to drag into order. What the X-ray model has found is in its place there already, faint till it's clicked. */
import { Activity, ArrowDown, ChevronRight, Circle, CircleDashed, Eye, EyeOff, FolderPlus, Lasso, Lock, LockOpen, MapPin, MoveUpRight, Scissors, Spline, Square, SquaresIntersect, SquaresUnite, Type } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Combined, Node, Shape } from '../format/schema.ts';
import { all, isCombined, isGroup, kids, labelled, topmost, type Drawn } from '../format/tree.ts';
import { askedAt } from './Menu.tsx';
import { nameOf, percent, type Found, type Line } from '../draw/anatomy.ts';

const ICONS = { box: Square, area: Lasso, line: Spline, ellipse: Circle, point: MapPin, text: Type, arrow: ArrowDown, beats: Activity };
const iconOf = (s: Shape | Combined) => s.shape === 'group' ? SquaresUnite : 'heads' in s && s.heads ? MoveUpRight : ICONS[s.shape === 'outline' ? (s.closed ? 'area' : 'line') : s.shape];

interface Props {
  lines: Line[]; drawn: Drawn[]; colour: (d: Drawn) => string; ink: string; /** The dashes that tell labels' boxes apart, if they're in use. */ edges: string[] | null;
  chosen: ReadonlySet<string>; hot: string | null;
  open: (key: string) => boolean; onOpen: (key: string, on: boolean) => void;
  say: (s: any) => string; warn: ((s: any) => string) | null;
  onChoose: (id: string, more: boolean) => void; onAdd: (f: Found[]) => void;
  /** Marks dragged, by id, or something found: into a group, or null for none, before what's named or else last. */
  onPlace: (what: string[] | Found, into: string | null, before: string | null) => void;
  /** Whether marks can go in one, and how. */
  takes: (to: Node, what: Node[]) => 'join' | 'in' | null;
  onLight: (id: string | null) => void; onHot: (id: string | null) => void; onNew: () => void;
  /** Out of sight, and out of reach, while working: neither is kept. */
  off: ReadonlySet<string>; locks: ReadonlySet<string>; onOff: (id: string) => void; onLock: (id: string) => void;
  onRename: () => void;
  /** Right-clicked. */
  onMenu: (id: string, asked: { at: [number, number]; keyed: boolean }) => void;
}
/** Where something being dragged would go, and how that's shown: a ring round a line, or a rule above it, below it, or below it all. */
interface Drop { key: string; how: 'in' | 'above' | 'below' | 'end'; into: string | null; before: string | null; /** How far in the rule starts, if not at that line's own level. */ depth?: number; /** It would be joined to that shape. */ join?: string }
/** Lines as they're shown, folds and all, each with what it's in. */
interface Shown { l: Line; over: Shown | null; beside: Line[]; depth: number }
const shownIn = (lines: Line[], open: Props['open'], over: Shown | null = null): Shown[] => lines.flatMap((l) => { const s = { l, over, beside: lines, depth: over ? over.depth + 1 : 0 }; return [s, ...(l.lines.length && open(l.key) ? shownIn(l.lines, open, s) : [])]; });
/** The id of the group a home's kept in, there yet or not. */
const homeId = (l: Line) => l.node?.id ?? l.home!.toLowerCase();
/** How near the top or bottom of the list it scrolls, in px, while dragging. */
const EDGE = 28;

export function Tree(p: Props) {
  const box = useRef<HTMLElement>(null), first = [...p.chosen][0] ?? '';
  // What's chosen on the picture is brought into view here, or else the group it's folded away in.
  useEffect(() => { if (first) box.current?.querySelector('[aria-pressed=true], .row--holds')?.scrollIntoView({ block: 'nearest' }); }, [first]);
  // And so is what's being pointed at there.
  useEffect(() => { if (p.hot) box.current?.querySelector('.row--hot')?.scrollIntoView({ block: 'nearest' }); }, [p.hot]);
  /** Up and down the list with the arrow keys, and in and out of a group. */
  const keys = (e: KeyboardEvent) => {
    const at = (e.target as HTMLElement).closest('.row'), way = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!at) return;
    if (way) { const all = [...box.current!.querySelectorAll('.row')]; e.preventDefault(); all[all.indexOf(at) + way]?.querySelector<HTMLElement>('.row__main')?.focus(); }
    const fold = at.querySelector<HTMLElement>('.row__fold'); if (fold && ((e.key === 'ArrowRight') !== (fold.ariaExpanded === 'true')) && /Right|Left/.test(e.key)) fold.click();
  };

  // ---- Dragging. The Group list and the arrows under it do the same without.
  const [drag, setDrag] = useState<{ keys: ReadonlySet<string>; name: string; at: [number, number]; drop: Drop | null } | null>(null), props = useRef(p); props.current = p;
  const held = useRef<{ from: [number, number]; key: string; on: boolean; x: number; y: number; timer: number; drop: Drop | null; what: string[] | Found } | null>(null), dragged = useRef(false);
  /** Where it would go if let go of here. */
  const dropAt = (x: number, y: number, what: string[] | Found): Drop | null => {
    const { lines, open, takes } = props.current, list = shownIn(lines, open), rows = [...box.current!.querySelectorAll<HTMLElement>('.row')], marks = lines.flatMap((l) => l.node ?? []);
    // Something found would be added as an area.
    const moving: Node[] = Array.isArray(what) ? topmost(marks, new Set(what)) : [{ id: '', label: nameOf(what.id, what.pieces.length), shape: 'area', points: [] }], inside = new Set(all(Array.isArray(what) ? moving : []).map((n) => n.id));
    /** Never inside itself. */
    const ok = (d: Drop) => (d.into && inside.has(d.into) ? null : d);
    const i = rows.findIndex((r) => y < r.getBoundingClientRect().bottom); if (i < 0) return rows.length ? { key: list.at(-1)!.l.key, how: 'end', into: null, before: null } : null;
    let at = list[i]!; const { l } = at, r = rows[i]!.getBoundingClientRect(), part = (y - r.top) / r.height, node = l.node;
    // Something found, or a group only there to show it: it goes in the group, in no order.
    if (!node) { const home = l.home ? at : at.over!; return ok({ key: home.l.key, how: 'in', into: homeId(home.l), before: null }); }
    const how = inside.has(node.id) ? null : takes(node, moving), edge = how ? 0.28 : 0.5;
    if (how && part >= edge && part <= 1 - edge) return ok({ key: l.key, how: 'in', into: node.id, before: null, ...(how === 'join' && { join: nameOfLine(l, props.current.say) }) });
    // Under the name of an unfolded group is first in it.
    const inner = how && part > 0.5 && isGroup(node) && open(l.key) ? l.lines.find((c) => c.node) : undefined; if (inner) return ok({ key: inner.key, how: 'above', into: node.id, before: inner.node!.id });
    // Between two lines. Under the last in a group, left of its icon is out of the group; and what can't be part of a combined shape goes outside it.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), last = () => at.beside.slice(at.beside.indexOf(at.l) + 1).every((c) => !c.node), above = part < edge;
    while (at.over && ((!above && last() && x < r.left + (at.depth * 1.125 + 1.5) * rem) || (at.over.l.node && !takes(at.over.l.node, moving)))) at = at.over;
    const home = at.over ? homeId(at.over.l) : null; if (above && at.l === l) return ok({ key: l.key, how: 'above', into: home, before: node.id });
    const next = at.beside.slice(at.beside.indexOf(at.l) + 1).find((c) => c.node); return ok({ key: l.key, how: 'below', into: home, before: next?.node!.id ?? null, depth: at.depth });
  };
  const grab = (e: PointerEvent) => {
    const t = e.target as Element, row = t.closest<HTMLElement>('.row'), i = row ? [...box.current!.querySelectorAll('.row')].indexOf(row) : -1, l = shownIn(p.lines, p.open)[i]?.l;
    // A finger scrolls the list.
    if (e.button || !e.isPrimary || e.pointerType === 'touch' || !l || !t.closest('.row__main') || (!l.found && !l.node)) return;
    held.current = { from: [e.clientX, e.clientY], key: l.key, on: false, x: e.clientX, y: e.clientY, timer: 0, drop: null, what: l.found ?? (p.chosen.has(l.node!.id) ? [...p.chosen] : [l.node!.id]) };
  };
  useEffect(() => {
    const stop = () => { const h = held.current; if (h) { clearInterval(h.timer); setTimeout(() => { dragged.current = false; }); } held.current = null; setDrag(null); return h; };
    const aim = () => { const h = held.current; if (!h) return; h.drop = dropAt(h.x, h.y, h.what); setDrag((d) => d && { ...d, drop: h.drop }); };
    const move = (e: PointerEvent) => {
      const h = held.current; if (!h) return; h.x = e.clientX; h.y = e.clientY;
      if (!h.on) {
        if (Math.hypot(e.clientX - h.from[0], e.clientY - h.from[1]) < 5) return; h.on = true; dragged.current = true;
        const shown = shownIn(props.current.lines, props.current.open), ids = new Set(Array.isArray(h.what) ? h.what : []), mine = shown.filter((s) => s.l.key === h.key || (s.l.node && ids.has(s.l.node.id)));
        const row = [...box.current!.querySelectorAll('.row')][shown.findIndex((s) => s.l.key === h.key)]; setDrag({ keys: new Set(mine.map((s) => s.l.key)), name: ids.size > 1 ? `${ids.size} marks` : row?.querySelector('.row__name')?.textContent?.replace(/^Add /, '') ?? '', at: [e.clientX, e.clientY], drop: null });
        h.timer = window.setInterval(() => { const r = box.current!.getBoundingClientRect(), by = h.y < r.top + EDGE ? -6 : h.y > r.bottom - EDGE ? 6 : 0; if (by) { box.current!.scrollBy(0, by); aim(); } }, 16);
      }
      e.preventDefault(); setDrag((d) => d && { ...d, at: [e.clientX, e.clientY] }); aim();
    };
    const up = () => { const h = stop(); if (h?.on && h.drop) props.current.onPlace(h.what, h.drop.into, h.drop.before); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && held.current?.on) { e.stopImmediatePropagation(); stop(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', key, true);
    return () => { stop(); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', key, true); };
  }, []);
  /** Letting go of something dragged isn't a click on what's under it. */
  const click = (e: MouseEvent) => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); } };
  return (
    <section ref={box} class={`tree${drag ? ' tree--drag' : ''}`} aria-labelledby="tree-title" onKeyDown={keys} onPointerDown={grab} onClickCapture={click}>
      <div class="panel__head"><h2 id="tree-title">Marks</h2><button type="button" class="tool tool--best" onClick={p.onNew}><FolderPlus size={18} aria-hidden="true" />New group</button></div>
      {!p.lines.length && <p class="quiet">Pick a tool and draw.</p>}
      <Lines {...p} depth={0} moving={drag?.keys ?? null} drop={drag?.drop ?? null} />
      {drag && <div class="tree__held" aria-hidden="true" style={{ left: `${drag.at[0] + 12}px`, top: `${drag.at[1] + 8}px` }}>{drag.name}{drag.drop?.join && <span class="quiet"> joins {drag.drop.join}</span>}</div>}
    </section>
  );
}
/** What a line is called: its label, or what it is, and which of several cut-outs. */
function nameOfLine(l: Line, say: Props['say'], role: 'cut' | 'overlap' | null = null, nth = 0): string {
  const { node: n, found, home } = l; if (found) return nameOf(found.id, found.pieces.length); if (!n) return home!;
  return labelled(n) ? n.label!.trim() : role === 'cut' ? `Cut-out${nth ? ` ${nth}` : ''}` : role === 'overlap' ? 'Overlap' : isCombined(n) ? 'Combined' : isGroup(n) ? 'Group' : say(n);
}
interface Drawing { depth: number; /** The lines being dragged. */ moving: ReadonlySet<string> | null; drop: Drop | null }
function Lines({ lines, depth, of, ...p }: Props & Drawing & { of?: Node | undefined }) {
  if (!lines.length) return null; const part = isCombined(of), cuts = part ? lines.filter((l, i) => i && l.node?.op === 'cut') : [];
  return <ul class="tree__list">{lines.map((l, i) => <Row key={l.key} {...p} lines={l.lines} l={l} part={part} role={(part && i && l.node?.op) || null} nth={cuts.length > 1 ? cuts.indexOf(l) + 1 : 0} depth={depth} />)}</ul>;
}
function Row({ l, nth, part, role, depth, ...p }: Props & Drawing & { l: Line; /** In a combined shape, and what it does to those before it. */ part: boolean; role: 'cut' | 'overlap' | null; /** Which of several cut-outs. */ nth: number }) {
  const { node, found, home } = l, on = p.open(l.key), folds = l.lines.length > 0, sure = found && percent(found);
  const mine = node ? p.drawn.find((d) => d.owner === node.id) : undefined, chosen = !!node && p.chosen.has(node.id);
  /** What's chosen is folded away in it. */
  const holds = !chosen && !on && !!node && all(kids(node)).some((s) => p.chosen.has(s.id)), boxes = p.edges && mine && p.drawn.some((d) => d.owner === node!.id && d.shape.shape === 'box');
  const name = nameOfLine(l, p.say, role, nth), drawnOne = node && (!isGroup(node) || node.combined);
  const Icon = found ? CircleDashed : role ? (role === 'cut' ? Scissors : SquaresIntersect) : drawnOne ? iconOf(node as Shape | Combined) : null, shapes = node ? kids(node).length : 0;
  const press = (e: MouseEvent) => { if (found) p.onAdd([found]); else if (node) p.onChoose(node.id, e.shiftKey || e.metaKey || e.ctrlKey); else p.onOpen(l.key, !on); };
  return (
    <li>
      <div class={`row${!node ? ' row--found' : ''}${chosen ? ' row--on' : ''}${holds ? ' row--holds' : ''}${found && p.hot === found.id ? ' row--hot' : ''}${node && p.off.has(node.id) ? ' row--off' : ''}${p.moving?.has(l.key) ? ' row--moving' : ''}${p.drop?.key === l.key ? ` row--${p.drop.how}` : ''}`} style={{ '--depth': depth, ...(p.drop?.key === l.key && p.drop.depth !== undefined && { '--at': p.drop.depth }) }}
        onContextMenu={(e) => { if (node) { e.preventDefault(); p.onMenu(node.id, askedAt(e, e.currentTarget)); } }} onMouseEnter={() => { if (found) p.onHot(found.id); else if (node) p.onLight(node.id); }} onMouseLeave={() => { p.onHot(null); p.onLight(null); }}>
        {folds ? <button key="fold" type="button" class="row__fold" aria-expanded={on} aria-label={`${on ? 'Fold' : 'Unfold'}: ${name}`} onClick={() => p.onOpen(l.key, !on)}><ChevronRight size={16} aria-hidden="true" /></button> : <span key="fold" class="row__fold" />}
        <button key="main" type="button" class="row__main" aria-pressed={node ? chosen : undefined} onClick={press} onDblClick={() => { if (node && !p.moving) p.onRename(); }} onFocus={() => { if (found) p.onHot(found.id); }} onBlur={() => { if (found) p.onHot(null); }}>
          {mine ? <span class="row__n" style={{ background: p.colour(mine), color: p.ink }}>{mine.n! + 1}</span> : Icon && <span class="row__icon" style={drawnOne ? { '--tone': p.colour(p.drawn.find((d) => d.id === node!.id)!) } : undefined}><Icon size={16} aria-hidden="true" /></span>}
          <span class={`row__name${node && labelled(node) && !part || home ? ' row__name--label' : ''}`}>{found && <span class="visually-hidden">Add </span>}{name}</span>
          {boxes && <svg class="row__edge" viewBox="0 0 9 5" aria-hidden="true"><rect x=".5" y=".5" width="8" height="4" rx=".6" fill={p.colour(mine!)} fill-opacity=".08" stroke={p.colour(mine!)} stroke-width=".7" stroke-dasharray={p.edges![mine!.n! % 4]} stroke-linecap={mine!.n! % 4 > 1 ? 'round' : 'butt'} /></svg>}
          {found ? <span class="row__more">{sure}%</span> : home && l.left.length ? <span class="row__more">{shapes} of {shapes + l.left.length}</span> : !on && shapes > 0 && <span class="row__more">{shapes}</span>}
        </button>
        {node && ([['off', p.off.has(node.id), p.onOff, 'Hide', 'Show', Eye, EyeOff], ['lock', p.locks.has(node.id), p.onLock, 'Lock', 'Unlock', LockOpen, Lock]] as const).map(([key, set, work, yes, no, Off, On]) => <button key={key} type="button" class="row__do" data-set={set || undefined} aria-label={`${set ? no : yes}: ${name}`} title={set ? no : yes} onClick={() => work(node.id)}>{set ? <On size={14} aria-hidden="true" /> : <Off size={14} aria-hidden="true" />}</button>)}
        {home && l.left.length > 1 && <button key="all" type="button" class="tool tool--best row__all" aria-label={`Add all ${l.left.length}: ${name}`} onClick={() => p.onAdd(l.left)}>Add all</button>}
      </div>
      {folds && on && <Lines {...p} lines={l.lines} of={node} depth={depth + 1} />}
    </li>
  );
}
