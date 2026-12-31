/** What a right-click offers: what can be done to what's there. Everything in it can be got at elsewhere too. */
import { useLayoutEffect, useRef } from 'preact/hooks';

export interface Act { name: string; /** The keys that do the same. */ keys?: string; /** Can't be done now. */ off?: boolean; danger?: boolean; work: () => void }
export interface Section { title?: string; acts: Act[] }
/** Opened from the keyboard, so the first thing in it is ready to press. */
const wasKeyed = (e: MouseEvent) => !(e.button === 2 || e.ctrlKey || (e as PointerEvent).pointerType === 'touch');
/** Where it was asked for, in the window. From the keyboard, that's by whatever `by` is. */
export function askedAt(e: MouseEvent, by?: Element | null): { at: [number, number]; keyed: boolean } { const keyed = wasKeyed(e), r = keyed && by?.getBoundingClientRect(); return { at: r ? [r.left + Math.min(24, r.width / 2), r.top + Math.min(24, r.height)] : [e.clientX, e.clientY], keyed }; }

export function Menu({ at: [x, y], keyed, sections, onClose }: { at: [number, number]; keyed: boolean; sections: Section[]; onClose: () => void }) {
  const over = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), was = useRef(document.activeElement as HTMLElement | null), gone = useRef(false);
  const items = () => [...menu.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')];
  /** The keyboard goes back to where it was first, so what's chosen here can send it somewhere else. */
  const close = () => { if (gone.current) return; gone.current = true; was.current?.focus({ preventScroll: true }); onClose(); };
  useLayoutEffect(() => {
    // Over everything, and wherever there's room for all of it.
    if (!over.current!.matches(':popover-open')) over.current!.showPopover(); const m = menu.current!, w = m.offsetWidth, h = m.offsetHeight, gap = 8;
    m.style.left = `${x + w + gap > innerWidth ? Math.max(gap, x - w) : x}px`; m.style.top = `${Math.max(gap, Math.min(y, innerHeight - h - gap))}px`; (keyed ? items()[0] : m)?.focus({ preventScroll: true });
    const away = () => close(); addEventListener('resize', away); addEventListener('blur', away); return () => { removeEventListener('resize', away); removeEventListener('blur', away); };
  }, []);
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation(); const all = items(), i = all.indexOf(document.activeElement as HTMLElement), to = { ArrowDown: (i + 1) % all.length, ArrowUp: i < 1 ? all.length - 1 : i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[to]?.focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); }
    // Or by its first letter.
    else if (/^\S$/.test(e.key) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); [...all.slice(i + 1), ...all.slice(0, i + 1)].find((b) => b.textContent!.toLowerCase().startsWith(e.key.toLowerCase()))?.focus(); }
  };
  return (
    <div ref={over} popover="manual" class="menu-over" onKeyDown={keys} onWheel={close}
      // A click anywhere else only closes it. Another right-click opens the one for there.
      onPointerDown={(e) => { if (e.target === over.current && !e.button && !e.ctrlKey) { e.preventDefault(); close(); } }}
      onContextMenu={(e) => { e.preventDefault(); if (e.target !== over.current) return; const { clientX, clientY } = e; close(); requestAnimationFrame(() => document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 }))); }}>
      <div ref={menu} class="menu" role="menu" tabIndex={-1} aria-label="What to do">
        {sections.filter((s) => s.acts.length).map((s, i) => <div key={i} class="menu__part" role="group" aria-label={s.title}>
          {s.title && <p class="menu__title" aria-hidden="true">{s.title}</p>}
          {s.acts.map((a) => <button key={a.name} type="button" role="menuitem" tabIndex={-1} class={`menu__item${a.danger ? ' menu__item--danger' : ''}`} disabled={a.off} onMouseMove={(e) => { if (e.movementX || e.movementY) e.currentTarget.focus({ preventScroll: true }); }} onClick={() => { close(); a.work(); }}>{a.name}{a.keys && <kbd aria-hidden="true">{a.keys}</kbd>}</button>)}
        </div>)}
      </div>
    </div>
  );
}
