/**
 * Puts some SVG in an element, keeping every node that can be kept and changing only what's different about it. A
 * browser gives the rest of a pinch, or of a scroll, to whatever it began on. If that's thrown away and drawn afresh
 * partway through, as marks used to be at every step of a zoom, the rest is lost.
 */
const SVG = 'http://www.w3.org/2000/svg', was = new WeakMap<Element, string>();
/** What a node goes by, if it goes by anything: a shape's id. */
const named = (n: Node) => (n instanceof Element && n.getAttribute('data-id')) || null;

export function morph(host: Element, inner: string): void {
  if (was.get(host) === inner) return; was.set(host, inner);
  const t = document.createElementNS(SVG, 'svg'); t.innerHTML = inner; match(host, t);
}
function match(now: Element, next: Element): void {
  // Some have more than one node to a name: beats, on each lead they cross.
  const byName = Map.groupBy([...now.childNodes], named), wanted = new Set([...next.childNodes].map(named)); let at = now.firstChild;
  for (const n of [...next.childNodes]) {
    // Past anything named that's gone.
    while (at && named(at) && !wanted.has(named(at))) { const gone = at; at = at.nextSibling; gone.remove(); }
    const id = named(n), had = id ? byName.get(id)?.shift() : at && !named(at) ? at : null;
    if (!had || had.nodeName !== n.nodeName) { now.insertBefore(n, at); continue; }
    if (had === at) at = at.nextSibling; else now.insertBefore(had, at);
    if (!(had instanceof Element)) { if (had.nodeValue !== n.nodeValue) had.nodeValue = n.nodeValue; continue; }
    const to = n as Element; for (const a of [...had.attributes]) if (!to.hasAttribute(a.name)) had.removeAttribute(a.name);
    for (const a of [...to.attributes]) if (had.getAttribute(a.name) !== a.value) had.setAttribute(a.name, a.value);
    match(had, to);
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
}
