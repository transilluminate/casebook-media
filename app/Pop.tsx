/** A button that opens a small panel by it: for what's wanted now and then. */
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';

/** name: what it's called, where what's on the button doesn't say. */
export function Pop({ label, name, children }: { label: ComponentChildren; name: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), id = useId();
  // Over everything, so nothing it sits in can clip it. Under the button, or over it if that's where the room is, its right edge in line.
  useLayoutEffect(() => {
    const p = panel.current; if (!p) return; if (!p.matches(':popover-open')) p.showPopover();
    const at = () => { const r = button.current!.getBoundingClientRect(), under = innerHeight - r.bottom > r.top; p.style.top = under ? `${r.bottom + 8}px` : 'auto'; p.style.bottom = under ? 'auto' : `${innerHeight - r.top + 8}px`; p.style.right = `${Math.max(8, Math.min(document.documentElement.clientWidth - r.right, document.documentElement.clientWidth - p.offsetWidth - 8))}px`; p.style.maxHeight = `${Math.max(160, (under ? innerHeight - r.bottom : r.top) - 16)}px`; };
    at(); addEventListener('resize', at); addEventListener('scroll', at, true); return () => { removeEventListener('resize', at); removeEventListener('scroll', at, true); };
  }, [!!open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.stopImmediatePropagation(); if (box.current!.contains(document.activeElement)) button.current!.focus(); setOpen(false); };
    addEventListener('pointerdown', away, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  }, [!!open]);
  return (
    <div ref={box} class="pop"
      // Tabbed out of. (Safari gives a clicked button no focus, so nowhere isn't somewhere else.)
      onFocusOut={(e) => { if (e.relatedTarget && !box.current!.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button ref={button} type="button" class="tool" aria-label={name} title={name} aria-expanded={!!open} aria-controls={id} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div ref={panel} id={id} popover="manual" class="pop__panel" role="group" aria-label={name}>{children}</div>}
    </div>
  );
}
