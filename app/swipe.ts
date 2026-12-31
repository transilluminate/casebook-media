/** A swipe sideways on a trackpad moves the picture about, and never goes back a page. The styles see to that in most browsers; Safari only listens to this. */
import { useEffect } from 'preact/hooks';

/** Whether anything from here outwards still has room to scroll that way. */
function room(from: Element | null, by: number): boolean {
  for (let e = from; e; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX) && (by < 0 ? e.scrollLeft > 0 : e.scrollLeft < e.scrollWidth - e.clientWidth - 1)) return true;
  return false;
}
export const useNoSwipe = () => useEffect(() => {
  const wheel = (e: WheelEvent) => { if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && !room(e.target as Element, e.deltaX)) e.preventDefault(); };
  addEventListener('wheel', wheel, { passive: false }); return () => removeEventListener('wheel', wheel);
}, []);
