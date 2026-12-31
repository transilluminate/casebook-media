/**
 * Where things are drawn: the paper, scan or clip underneath, and the marks over it. Takes hold of shapes and their
 * grips, and draws new ones. It knows nothing of leads or frames: the surface does (draw/surface.ts).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { FONT_NAME, LEAD, roomFor } from '../draw/svg.ts';
import { TIP, TURN, type Grip, type Pt, type Surface, type ToolId } from '../draw/surface.ts';
import { Spinner } from './Busy.tsx';
import { askedAt } from 'casebook-core';
import { morph } from './morph.ts';

type Ids = ReadonlySet<string>;
/** Shapes by id, as they are after a change. */
export type Swap = ReadonlyMap<string, unknown>;
interface Props {
  /** Made for the marks as they are, or with some swapped for how they look mid-drag. */
  surface: (swap?: Swap) => Surface<any>;
  shapeAt: (id: string) => any;
  /** colour: choosing one from the picture. */
  tool: ToolId | 'colour';
  /** Every shape chosen, and the one showing what to take hold of it by. */ chosen: Ids; held: string | null; grip: string | null; /** It shows its points, not the box round it. */ points: boolean; lit: Ids | null;
  /** Can't be taken hold of here: whatever's behind it is, instead. */
  locked: Ids;
  /** Held, the space bar and a drag move the picture about. Not on a clip, where it plays. */
  hand: boolean;
  /** Brings part of the picture up to size, or all of it. */
  show: { current: ((box: [number, number, number, number] | null) => void) | null };
  /** How big it's drawn: 1 fits the space. */
  zoom: number;
  onZoom: (z: number) => void;
  /** Narrower than this, in px, and it scrolls sideways instead. */
  least: number;
  label: string;
  /** What's only suggested, to show over it all. */
  offers: { shape: unknown; hot: boolean; faint?: boolean }[];
  /** What goes under the marks: what they were like a moment ago. */
  under: ((u: number, fit: number) => string) | null;
  /** A box that's being worked on: a spinner's in the middle of it. */
  working: { from: Pt; to: Pt } | null;
  /** For a tool that points rather than draws: what the pointer's on, and what to show by it. */
  onSpot: (at: Pt | null) => void;
  onTap: (at: Pt, touch: boolean, over: string | null) => void;
  tag: ComponentChildren;
  /** more: as well as what's chosen already. */
  onChoose: (id: string | null, grip?: string | null, more?: boolean) => void;
  /** Everything inside a box dragged round it. Left out where that means nothing. */
  onRound?: ((ids: string[], more: boolean) => void) | undefined;
  /** Of what's inside something chosen: that something. It's what goes, if it's dragged. */
  whole: (id: string) => string | null;
  /** Being clicked round, corner by corner, or not any more. */
  onCorners: (on: boolean) => void;
  /** another: it's a copy that goes there. */
  onMove: (shapes: Swap, another: boolean) => void;
  onDraw: (shape: unknown) => void;
  onTooSmall: () => void;
  /** Takes hold: a clip stops playing. */
  onHold: () => void;
  /** Words being typed where they'll be, and what to do with them after. */
  writing: { shape: { at: Pt; text: string; size: number; turn?: number | undefined }; high: number; wide: number; colour: string; onDone: (text: string) => void } | null;
  /** The text tool, on some that's there already. */
  onWrite: (id: string) => void;
  /** Right-clicked: on what, where in the window, and where on the picture. */
  onMenu: (id: string | null, asked: { at: [number, number]; keyed: boolean }, spot: Pt) => void;
  /** sure: both clicks were on what was chosen already. */
  onDoublePoint: (at: Pt, u: number, sure: boolean) => void;
  children: ComponentChildren;
}
type Drag = { kind: 'draw'; path: Pt[] } | { kind: 'round'; from: Pt; moved: boolean; over: string | null; more: boolean } | { kind: 'move'; ids: string[]; grip: string | null; from: Pt; moved: boolean; one?: string; another?: boolean } | { kind: 'tap'; at: string | null; grip: string | null } | { kind: 'pan'; from: Pt; left: number; top: number; moved: boolean; tap?: Pt; over?: string | null };

export const CLOSEST = 8, FURTHEST = 0.25;
const GAP = 8;
/** Every tool that draws can be clicked with instead: round it corner by corner, or, for these, on two opposite corners. */
const CORNERS: string[] = ['area', 'line'], PAIRS: string[] = ['box', 'ellipse', 'trace', 'pointer'];
/** With Shift held: a square, a circle, or a line at a multiple of 45°. */
const evened = (tool: string, [x, y]: Pt, q: Pt): Pt => {
  const dx = q[0] - x, dy = q[1] - y; if (PAIRS.includes(tool) && tool !== 'pointer') { const m = Math.max(Math.abs(dx), Math.abs(dy)); return [x + m * Math.sign(dx || 1), y + m * Math.sign(dy || 1)]; }
  const t = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), far = Math.hypot(dx, dy); return [x + far * Math.cos(t), y + far * Math.sin(t)];
};
/** What a tool that points rather than draws does. */
const POINTS: string[] = ['anatomy', 'colour'];

export function Stage(p: Props) {
  const sheet = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), [{ u, fit }, setU] = useState({ u: 1, fit: 1 }), drag = useRef<Drag | null>(null), [live, setLive] = useState<Swap | null>(null), [trail, setTrail] = useState(''), [over, setOver] = useState<Pt | null>(null), before = useRef<{ held: string | null; badge: boolean }[]>([]);
  const stage = useRef<HTMLDivElement>(null), [hand, setHand] = useState(false), tag = useRef<HTMLDivElement>(null), tip = useRef<Pt>([0, 0]), props = useRef(p); props.current = p;
  const plain = p.surface(), [x, y, w, h] = plain.view, shown = live && !(drag.current?.kind === 'move' && drag.current.another) ? p.surface(live) : plain;
  useLayoutEffect(() => {
    const measure = () => { const r = svg.current!.getBoundingClientRect(); if (r.width) { const u = w / r.width, fit = u * props.current.zoom; setU((was) => (was.u === u && Math.abs(was.fit - fit) < fit * 1e-3 ? was : { u, fit })); } };
    const o = new ResizeObserver(measure); o.observe(svg.current!); measure(); return () => o.disconnect();
  }, [w]);
  const spot = (e: { clientX: number; clientY: number }): Pt => { const r = svg.current!.getBoundingClientRect(); return [x + ((e.clientX - r.left) / r.width) * w, y + ((e.clientY - r.top) / r.height) * h]; };

  // ---- Closer and further, round the pointer or the middle
  const middle = useRef<Pt>([0.5, 0.5]), pin = useRef<{ at: Pt; to: Pt } | null>(null);
  const noteMiddle = () => { const s = stage.current!.getBoundingClientRect(), r = sheet.current!.getBoundingClientRect(); if (r.width) middle.current = [(s.left + s.width / 2 - r.left) / r.width, (s.top + s.height / 2 - r.top) / r.height]; };
  const zoomAt = (z: number, cx: number, cy: number) => { const r = sheet.current!.getBoundingClientRect(); pin.current = { at: [(cx - r.left) / r.width, (cy - r.top) / r.height], to: [cx, cy] }; props.current.onZoom(Math.max(FURTHEST, Math.min(CLOSEST, z))); };
  useLayoutEffect(() => {
    const s = stage.current!, b = s.getBoundingClientRect(), r = sheet.current!.getBoundingClientRect(), { at, to } = pin.current ?? { at: middle.current, to: [b.left + b.width / 2, b.top + b.height / 2] as Pt }; pin.current = null;
    s.scrollLeft += r.left + at[0] * r.width - to[0]; s.scrollTop += r.top + at[1] * r.height - to[1]; noteMiddle();
  }, [p.zoom]);
  useEffect(() => {
    const s = stage.current!; let from = 1;
    // A pinch on a trackpad comes as a wheel with Ctrl held, except in Safari, which has events of its own.
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomAt(props.current.zoom * Math.exp(-0.01 * Math.max(-25, Math.min(25, e.deltaY))), e.clientX, e.clientY); };
    const pinch = (e: Event) => { const g = e as Event & { scale: number; clientX: number; clientY: number }; e.preventDefault(); if (e.type === 'gesturestart') { from = props.current.zoom; cancel(); } else zoomAt(from * g.scale, g.clientX, g.clientY); };
    s.addEventListener('wheel', wheel, { passive: false }); s.addEventListener('gesturestart', pinch); s.addEventListener('gesturechange', pinch);
    return () => { s.removeEventListener('wheel', wheel); s.removeEventListener('gesturestart', pinch); s.removeEventListener('gesturechange', pinch); };
  }, []);

  p.show.current = (box) => {
    if (!box) return p.onZoom(1); const s = stage.current!, r = sheet.current!.getBoundingClientRect(), b = s.getBoundingClientRect(), [l, t, rt, bt] = box, wide = Math.max(rt - l, w / 40), tall = Math.max(bt - t, h / 40), z = Math.max(FURTHEST, Math.min(CLOSEST, 0.7 * Math.min(s.clientWidth / ((wide / w) * (r.width / p.zoom)), s.clientHeight / ((tall / h) * (r.height / p.zoom))))), at: Pt = [((l + rt) / 2 - x) / w, ((t + bt) / 2 - y) / h];
    if (Math.abs(z - p.zoom) < 1e-3) { s.scrollLeft += r.left + at[0] * r.width - b.left - s.clientWidth / 2; s.scrollTop += r.top + at[1] * r.height - b.top - s.clientHeight / 2; return; }
    pin.current = { at, to: [b.left + s.clientWidth / 2, b.top + s.clientHeight / 2] }; p.onZoom(z);
  };
  // ---- The space bar, held, moves the picture about, whatever the tool. Not if someone's got to a button by keyboard: then it presses it.
  useEffect(() => {
    let tabbed = false; const key = (e: KeyboardEvent) => { if (e.key === 'Tab') tabbed = true; }, press = () => { tabbed = false; }; addEventListener('keydown', key, true); addEventListener('pointerdown', press, true);
    const on = (e: KeyboardEvent) => { if (e.key !== ' ' || !props.current.hand || (e.target as HTMLElement).closest(`input, textarea, select, dialog, [popover]${tabbed ? ', button, a, summary' : ''}`)) return; e.preventDefault(); if (!e.repeat) setHand(true); }, off = (e: Event) => { if (!('key' in e) || e.key === ' ') setHand(false); };
    // Nor does letting go press what was clicked last.
    const done = (e: KeyboardEvent) => { if (e.key === ' ' && stage.current?.dataset['hand']) e.preventDefault(); off(e); };
    addEventListener('keydown', on); addEventListener('keyup', done); addEventListener('blur', off); return () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', press, true); removeEventListener('keydown', on); removeEventListener('keyup', done); removeEventListener('blur', off); };
  }, []);

  /** By the pointer, on whichever side there's room. */
  const placeTag = () => { const t = tag.current; if (!t) return; const f = (t.offsetParent as HTMLElement).getBoundingClientRect(), [x, y] = [tip.current[0] - f.left, tip.current[1] - f.top], w = t.offsetWidth, h = t.offsetHeight; t.style.left = `${x + 18 + w < f.width ? x + 18 : Math.max(GAP, x - 18 - w)}px`; t.style.top = `${Math.max(GAP, Math.min(stage.current!.offsetHeight - h - GAP, y + 18))}px`; };
  useLayoutEffect(placeTag);
  useEffect(() => { const s = stage.current!, again = () => { if (stage.current && sheet.current) noteMiddle(); }, o = new ResizeObserver(again); o.observe(s); o.observe(sheet.current!); s.addEventListener('scroll', again, { passive: true }); return () => { o.disconnect(); s.removeEventListener('scroll', again); }; }, []);
  /** While something's being dragged, what floats gets out of the way. */
  const busy = (on: boolean) => { const f = stage.current!.parentElement!; if (on) f.dataset['busy'] = ''; else delete f.dataset['busy']; };

  /** On the box round some beats, rather than on a beat: there's room in it to draw, or to scroll. */
  const roomy = (e: PointerEvent) => !!(e.target as Element).closest('[data-zone]');
  const under = (e: PointerEvent): string | null => { const g = (e.target as Element).closest<SVGGElement>('[data-id]'); return g && (p.tool === 'select' || !roomy(e)) ? g.dataset['id']! : null; };

  /** On an ECG, the arrow tool over an arrow: it's that one that's wanted, not another on top. */
  const mine = (e: PointerEvent) => { const id = p.tool === 'arrow' ? under(e) : null; return !!id && p.shapeAt(id)?.shape === 'arrow'; };

  // ---- Corner to corner: a click for each, with straight lines between. For what a hand isn't steady enough to draw.
  const corners = useRef<Pt[]>([]), shut = p.tool !== 'line', pair = PAIRS.includes(p.tool), tool = p.tool as ToolId, enough = () => !pair && corners.current.length >= (shut ? 3 : 2);
  const showCorners = (to?: Pt) => { const c = corners.current; setTrail(c.length ? plain.trail(tool, to ? [...c, to] : c, u, fit) + c.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="${(i ? 3 : 5) * u}" fill="#fff" stroke="#1d1b18" stroke-width="${1.5 * u}"/>`).join('') : ''); };
  const endCorners = (keep: boolean) => { const c = corners.current, ok = keep && enough(); if (!c.length) return; corners.current = []; setTrail(''); p.onCorners(false); if (ok) p.onDraw(plain.corners!(tool, c)); };
  const cornersNow = useRef({ end: endCorners, show: showCorners, enough }); cornersNow.current = { end: endCorners, show: showCorners, enough };
  useEffect(() => () => { if (corners.current.length) { corners.current = []; setTrail(''); props.current.onCorners(false); } }, [p.tool]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!corners.current.length || (e.target as HTMLElement).closest('input, textarea, select')) return; const c = cornersNow.current;
      if (e.key === 'Escape') c.end(false); else if (e.key === 'Enter') c.end(true); else if (e.key === 'Backspace') { corners.current = corners.current.slice(0, -1); if (corners.current.length) c.show(); else { setTrail(''); props.current.onCorners(false); } } else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, []);

  const down = (e: PointerEvent) => {
    const pan = (): Drag => ({ kind: 'pan', from: [e.clientX, e.clientY], left: stage.current!.scrollLeft, top: stage.current!.scrollTop, moved: false });
    if (e.button === 1 || (hand && !e.button)) { e.preventDefault(); drag.current = pan(); svg.current!.setPointerCapture(e.pointerId); return; }
    if (e.button || !e.isPrimary) return;
    // A click off some words being typed is only the end of typing.
    if (p.writing) { e.preventDefault(); sheet.current!.focus({ preventScroll: true }); return; }
    if (corners.current.length) {
      const c = corners.current, q = e.shiftKey ? evened(p.tool, c.at(-1)!, spot(e)) : spot(e), by = (a: Pt) => Math.hypot(a[0] - q[0], a[1] - q[1]) < (e.pointerType === 'touch' ? 24 : 10) * u; e.preventDefault();
      if (pair) { const s = plain.make(tool, [c[0]!, q], u); if (s) { corners.current = []; setTrail(''); p.onCorners(false); p.onDraw(s); } return; }
      if (enough() && ((shut && by(c[0]!)) || by(c.at(-1)!))) endCorners(true); else if (!by(c.at(-1)!)) { c.push(q); showCorners(); } return;
    }
    if (POINTS.includes(p.tool)) { drag.current = { ...pan(), tap: spot(e), over: under(e) } as Drag; tip.current = [e.clientX, e.clientY]; if (e.pointerType !== 'touch') { svg.current!.setPointerCapture(e.pointerId); e.preventDefault(); } sheet.current!.focus({ preventScroll: true }); return; }
    before.current = [...before.current.slice(-1), { held: p.held, badge: !!(e.target as Element).closest('.badge') }];
    /** A drawing tool draws, on top of anything: that's how one shape's built on another. Only right on a handle does it take hold of that. */
    const pen = p.tool !== 'select' && !!plain.corners;
    const q = spot(e), over = under(e), whole = over && p.whole(over), more = e.shiftKey || e.metaKey || e.ctrlKey, shape = p.held && p.shapeAt(p.held), every = shape ? plain.grips(shape, { grip: p.grip, points: p.points, u }) : [], all = every.filter((g) => g.id !== TURN), side = (i: 0 | 1) => Math.max(...all.map((g) => g.at[i])) - Math.min(...all.map((g) => g.at[i]));
    // Inside something small, leave its middle free to move it by.
    const finger = (e.pointerType === 'touch' ? 24 : 13) * u, reach = Math.min(finger, all.length > 1 && !all.some((g) => g.bare) && over && over === p.held ? Math.max(5 * u, 0.3 * Math.min(side(0), side(1))) : Infinity);
    // The nearest grip in reach, since on a small outline their targets overlap. A pin's tip has less, as its head is to move it by.
    const nearest = (g: Grip[], within: number) => g.map((x) => [x, Math.hypot(x.at[0] - q[0], x.at[1] - q[1])] as const).filter(([g, d]) => d < (g.id === TIP ? Math.min(within, (e.pointerType === 'touch' ? 14 : 8) * u) : within)).sort((a, b) => a[1] - b[1])[0]?.[0], near = pen ? nearest(every, Math.min(finger, 9 * u)) : nearest(every.filter((g) => g.id === TURN), finger) ?? nearest(all, reach);
    // One beat of many is its own thing to take hold of, before the rest are chosen.
    const beat = over && over !== p.held ? nearest(plain.grips(p.shapeAt(over)).filter((g) => g.bare), finger)?.id ?? null : null;
    const round = p.tool === 'select' && !!p.onRound && e.pointerType !== 'touch' && (more || (!over && p.zoom <= 1));
    if (round && !near) { drag.current = { kind: 'round', from: q, moved: false, over: whole ?? over, more }; svg.current!.setPointerCapture(e.pointerId); e.preventDefault(); sheet.current!.focus({ preventScroll: true }); return; }
    if (more && p.tool === 'select') { if (over) p.onChoose(whole ?? over, null, true); return; }
    if (p.held && shape && near) drag.current = { kind: 'move', ids: [p.held], grip: near.id, from: q, moved: false };
    else if (p.tool !== 'select' && !mine(e) && (pen || !(over && p.chosen.has(over)))) { drag.current = { kind: 'draw', path: [q] }; setTrail(plain.trail(tool, [q], u)); }
    else if (over && (e.pointerType !== 'touch' || ((p.chosen.has(over) || whole) && !roomy(e)))) {
      // One of several chosen, or a part of one that is: they all go. Let go without moving, and it's that one.
      const several = !!whole || (p.chosen.has(over) && !p.held); drag.current = { kind: 'move', ids: several ? [...p.chosen].filter((id) => !p.locked.has(id)) : [over], grip: beat, from: q, moved: false }; if (!several) p.onChoose(over, beat); else drag.current.one = over;
    }
    // Nothing there: it's the picture that's moved about.
    else if (!over && p.zoom > 1 && e.pointerType !== 'touch') { drag.current = pan(); svg.current!.setPointerCapture(e.pointerId); return; }
    // A finger on something not yet chosen may be scrolling: wait to see.
    else drag.current = { kind: 'tap', at: over, grip: beat };
    if (drag.current.kind !== 'tap') { svg.current!.setPointerCapture(e.pointerId); e.preventDefault(); sheet.current!.focus({ preventScroll: true }); p.onHold(); }
    if (near && near.id !== TURN) p.onChoose(p.held, near.id);
  };
  const move = (e: PointerEvent) => {
    if (corners.current.length) return showCorners(e.shiftKey ? evened(p.tool, corners.current.at(-1)!, spot(e)) : spot(e));
    const d = drag.current; if (!d && POINTS.includes(p.tool) && e.pointerType !== 'touch') { tip.current = [e.clientX, e.clientY]; placeTag(); p.onSpot(spot(e)); return; }
    if (!d && plain.preview && e.pointerType !== 'touch') setOver(p.tool === 'beats' || (p.tool === 'arrow' && !mine(e)) ? spot(e) : null); if (!d || d.kind === 'tap') return;
    if (d.kind === 'pan') { const dx = e.clientX - d.from[0], dy = e.clientY - d.from[1]; if (d.moved || Math.hypot(dx, dy) > 3) { d.moved = true; busy(true); stage.current!.scrollTo(d.left - dx, d.top - dy); } return; }
    const q = spot(e);
    if (d.kind === 'round') { if (!d.moved && Math.hypot(q[0] - d.from[0], q[1] - d.from[1]) < 4 * u) return; d.moved = true; busy(true); setTrail(`<rect x="${Math.min(q[0], d.from[0])}" y="${Math.min(q[1], d.from[1])}" width="${Math.abs(q[0] - d.from[0])}" height="${Math.abs(q[1] - d.from[1])}" fill="#7fd6ff" fill-opacity=".15" stroke="#1f56b3" stroke-width="${1.5 * u}"/>`); return; }
    if (d.kind === 'draw' && pair) { d.path = [d.path[0]!, e.shiftKey ? evened(p.tool, d.path[0]!, q) : q]; busy(true); setTrail(plain.trail(tool, d.path, u, fit)); return; }
    // An arrow on an ECG goes where it's let go.
    if (d.kind === 'draw' && p.tool === 'arrow') { d.path = [q]; busy(true); setTrail(plain.trail(tool, d.path, u)); return; }
    if (d.kind === 'draw') { const last = d.path.at(-1)!; if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 2 * u) { d.path.push(q); busy(true); setTrail(plain.trail(tool, d.path, u, fit)); } return; }
    if (!d.moved && Math.hypot(q[0] - d.from[0], q[1] - d.from[1]) < (e.pointerType === 'touch' ? 6 : 3) * u) return;
    d.moved = true; busy(true); let by: Pt = [q[0] - d.from[0], q[1] - d.from[1]];
    if (d.grip === TURN) { const s = p.shapeAt(d.ids[0]!), m = plain.middle!(s), at = (z: Pt) => (Math.atan2(z[1] - m[1], z[0] - m[0]) * 180) / Math.PI, had = (s as { turn?: number }).turn ?? 0, to = at(q) - at(d.from); return setLive(new Map([[d.ids[0]!, plain.turned!(s, e.shiftKey ? Math.round((had + to) / 15) * 15 - had : to)]])); }
    // All of it, with Shift: straight along or straight down. With Alt, it's a copy that goes, and this one stays.
    if (!d.grip) { d.another = e.altKey && !!plain.ghost; if (e.shiftKey) by = Math.abs(by[0]) > Math.abs(by[1]) ? [by[0], 0] : [0, by[1]]; }
    const now = new Map(d.ids.map((id) => [id, plain.move(p.shapeAt(id), d.grip, by, { free: e.altKey, even: e.shiftKey, fit })]));
    if (d.another) setTrail([...now.values()].map((s) => plain.ghost!(s, u, true, false, fit)).join('')); else setTrail(d.ids.length === 1 ? plain.guide?.(now.get(d.ids[0]!), d.grip, u) ?? '' : ''); setLive(now);
  };
  const up = (e: PointerEvent) => {
    const d = drag.current, l = live; drag.current = null; setLive(null); setTrail(''); busy(false);
    if (!d) return;
    if (d.kind === 'pan') { if (!d.moved && !e.button) { if (d.tap) p.onTap(d.tap, e.pointerType === 'touch', d.over ?? null); else p.onChoose(null); } return; }
    if (d.kind === 'round') {
      if (!d.moved) { if (d.over) p.onChoose(d.over, null, d.more); else if (!d.more) p.onChoose(null); return; }
      const z = spot(e), [l, t, r, b] = [Math.min(z[0], d.from[0]), Math.min(z[1], d.from[1]), Math.max(z[0], d.from[0]), Math.max(z[1], d.from[1])];
      p.onRound!([...svg.current!.querySelectorAll<SVGGElement>('[data-id]:not([data-part])')].filter((g) => {
        const id = g.dataset['id']!, c = g.getBoundingClientRect(), [x0, y0, x1, y1] = plain.extent?.(p.shapeAt(id)) ?? [...spot({ clientX: c.left, clientY: c.top }), ...spot({ clientX: c.right, clientY: c.bottom })] as [number, number, number, number]; return x0 >= l && y0 >= t && x1 <= r && y1 <= b;
      }).map((g) => g.dataset['id']!), d.more); return;
    }
    if (d.kind === 'tap') p.onChoose(d.at, d.grip);
    else if (d.kind === 'draw' && p.tool === 'text') { const id = under(e); if (id && p.shapeAt(id)?.shape === 'text') p.onWrite(id); else p.onDraw(plain.make(tool, d.path, u)); }
    else if (d.kind === 'draw') { const s = plain.make(tool, d.path, u), over = !s && !plain.corners && under(e); if (s) p.onDraw(s); else if (over) p.onChoose(over, null); else if (pair || CORNERS.includes(p.tool)) { corners.current = [d.path[0]!]; showCorners(); p.onCorners(true); } else p.onTooSmall(); }
    else if (d.moved && l) p.onMove(l, !!d.another); else if (d.one) p.onChoose(d.one);
  };
  /** Asked for by the keyboard, it's for what's chosen. */
  const context = (e: MouseEvent) => {
    if ((e.target as Element).closest('textarea')) return; e.preventDefault(); if (corners.current.length) return; cancel();
    const t = e.target as Element, asked = askedAt(e, svg.current!.querySelector('.chosen') ?? sheet.current), id = asked.keyed ? p.held ?? [...p.chosen][0] ?? null : t.closest('.grip') ? p.held : t.closest<SVGGElement>('[data-id]')?.dataset['id'] ?? null;
    p.onMenu(id, asked, spot({ clientX: asked.at[0], clientY: asked.at[1] }));
  };
  const cancel = () => { drag.current = null; setLive(null); setTrail(''); busy(false); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && drag.current) { e.stopImmediatePropagation(); cancel(); } }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);

  const drawn = (p.locked.size ? `<style>${[...p.locked].map((id) => `[data-id="${id}"]`).join()}{pointer-events:none}</style>` : '') + (p.under?.(u, fit) ?? '') + shown.marks({ u, fit, chosen: p.chosen, held: p.held, grip: p.grip, points: p.points, lit: p.lit }) + p.offers.map((o) => plain.ghost?.(o.shape, u, o.hot, o.faint, fit) ?? '').join('') + (trail || (plain.preview?.(tool, over, u) ?? ''));
  useLayoutEffect(() => morph(svg.current!, drawn), [drawn]);

  return (<>
    <div ref={stage} class="stage" data-tool={p.tool} data-pen={(p.tool !== 'select' && !!plain.corners) || undefined} data-closer={p.zoom > 1 || undefined} data-hand={hand || undefined} onContextMenu={context}>
      <div ref={sheet} class="stage__sheet" tabIndex={0} role="group" aria-label={p.label} style={{ width: `calc(min(100cqw - 2 * var(--in), (100cqh - 2 * var(--in)) * ${w / h}) * ${p.zoom})`, minWidth: `${p.least * p.zoom}px`, aspectRatio: `${w} / ${h}` }}>
        {p.children}
        <svg ref={svg} class="stage__marks" viewBox={`${x} ${y} ${w} ${h}`} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={() => { setOver(null); if (POINTS.includes(p.tool)) p.onSpot(null); }}
          // Only on what the first of the two clicks was on, if not on what was chosen before that. And never on its number.
          onDblClick={(e) => { const [a, b] = before.current; if (p.tool === 'select' && a && b && !a.badge && !b.badge && b.held !== null && b.held === p.held) p.onDoublePoint(spot(e), u, a.held === b.held); }}
        />
        {p.working && <span class="stage__working" style={{ left: `${(((p.working.from[0] + p.working.to[0]) / 2) * plain.size[0] - x) / w * 100}%`, top: `${(((p.working.from[1] + p.working.to[1]) / 2) * plain.size[1] - y) / h * 100}%` }}><Spinner big /></span>}
        {p.writing && <Writer {...p.writing} view={plain.view} u={u} />}
      </div>
    </div>
    {p.tag && <div ref={tag} class="float tag" aria-hidden="true">{p.tag}</div>}
  </>);
}
/** Typed straight onto the picture, in the type it will have. Escape, or a click anywhere else, is the end of it. */
function Writer({ shape: s, high, wide, colour, onDone, view: [x, y, w, h], u }: NonNullable<Props['writing']> & { view: Surface<any>['view']; u: number }) {
  const box = useRef<HTMLTextAreaElement>(null), [text, setText] = useState(s.text), done = useRef(onDone), size = (s.size * high) / u, [across, down] = roomFor(text || ' '); done.current = onDone;
  // At once, so the first letter isn't lost.
  useLayoutEffect(() => { box.current!.focus({ preventScroll: true }); box.current!.select(); }, []);
  return <textarea ref={box} class="writer" aria-label="Text on the picture" rows={1} spellcheck wrap="off" value={text} onInput={(e) => setText(e.currentTarget.value)} onBlur={(e) => done.current(e.currentTarget.value)}
    onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.closest<HTMLElement>('.stage__sheet')!.focus({ preventScroll: true }); } }}
    style={{ left: `${((s.at[0] * wide - x) / w) * 100}%`, top: `${((s.at[1] * high - y) / h) * 100}%`, width: `${(across + 0.8) * size}px`, height: `${down * size + 8}px`, fontFamily: FONT_NAME, fontSize: `${size}px`, lineHeight: LEAD, color: colour, transform: `translate(-50%, -50%) rotate(${s.turn ?? 0}deg)` }} />;
}
