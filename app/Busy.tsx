/** Something's being worked on: said only if it takes long enough to wonder about, and then not for so short a time that it flashes. */
import { useEffect, useRef, useState } from 'preact/hooks';

/** Whether to say so. Nothing under `after` ms is worth it; once it's up, it's up for at least `least`. */
export function useLinger(on: boolean, after = 250, least = 600): boolean {
  const [shown, setShown] = useState(false), since = useRef(0);
  useEffect(() => {
    if (on === shown) return; const id = setTimeout(() => { if (on) since.current = performance.now(); setShown(on); }, on ? after : Math.max(0, least - (performance.now() - since.current))); return () => clearTimeout(id);
  }, [on, shown, after]);
  return shown;
}
/** Goes round even while the page is hard at work: a browser turns it without the page's help. */
export const Spinner = ({ big }: { big?: boolean }) => <span class={`spinner${big ? ' spinner--big' : ''}`} aria-hidden="true" />;
