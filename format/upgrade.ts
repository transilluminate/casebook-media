/**
 * Items as they used to be, made into items as they are. Version 1 had layers of labels, each with a list of shapes. A
 * label with one shape is now that shape with a label; with several, a group. A layer is a group with a label.
 */
import { freshId } from './tree.ts';
import type { Node } from './schema.ts';

const VERSION_1_DEFAULT = 'Findings';
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));
/** Layers as a tree. `were`: where each shape was, "<label id>/<which shape>", and its id now. */
export function fromLayers(layers: any[]): { marks: Node[]; were: Record<string, string> } {
  const were: Record<string, string> = {}, used = new Set<string>(layers.flatMap((l) => l.marks.map((m: any) => m.id)));
  const name = (word: string) => { const id = freshId([], word, used); used.add(id); return id; };
  const one = (m: any): Node => {
    const { id, label, describe, tissue, shapes } = m, about = clean({ label, describe, tissue });
    // What an arrow says beside it was called its label.
    const bare = ({ label: text, ...s }: any) => ({ ...s, ...(text && { text }) });
    if (shapes.length === 1) { were[`${id}/0`] = id; return { id, ...about, ...bare(shapes[0]) } as Node; }
    return { id, ...about, shape: 'group', children: shapes.map((s: any, k: number) => { const own = name(s.shape === 'outline' ? (s.closed ? 'area' : 'line') : s.shape); were[`${id}/${k}`] = own; return { id: own, ...bare(s) }; }) } as Node;
  };
  // The one layer everything went in unless someone said otherwise says nothing, so it goes.
  const marks = layers.flatMap((l): Node[] => (l.label === VERSION_1_DEFAULT ? l.marks.map(one) : [{ id: used.has(l.id) ? name(l.id) : (used.add(l.id), l.id), label: l.label, shape: 'group', children: l.marks.map(one) } as Node]));
  return { marks, were };
}
/** Pieces cut out of an area were a list on it (holes), then shapes in it (cut). Now it and they are parts of a combined shape. */
function cutOuts(marks: any[]): any[] {
  const used = new Set<string>(), note = (n: any) => { used.add(n.id); n.children?.forEach(note); }; marks.forEach(note);
  const name = (word: string) => { const id = freshId([], word, used); used.add(id); return id; };
  const one = (n: any): any => {
    if (n.shape === 'group') return { ...n, children: n.children.map(one) }; if (!n.holes && !n.children) return n;
    const { id, label, describe, tissue, colour, line, fill, holes, children, ...rest } = n, cuts = children ?? holes.map((points: unknown) => ({ points, ...(n.smooth && { smooth: true }) }));
    return { id, ...clean({ label, describe, tissue, colour, line, fill }), shape: 'group', combined: true, children: [{ id: name('area'), ...rest }, ...cuts.map((c: any) => ({ ...c, id: c.id ?? name('cut-out'), shape: 'area', op: 'cut' }))] };
  };
  return marks.map(one);
}
/** What's on disk, in today's terms. Anything already so is handed straight back. `were`: new ids for shapes that had none. */
export function upgrade(json: any): { json: any; were: Record<string, string> } {
  let were = {};
  // The version was under the editor's first name.
  if (json && 'calipers' in json) { const { calipers, ...rest } = json; json = { format: calipers, ...rest }; }
  if (json?.format === 1 && Array.isArray(json.layers)) { const { layers, ...rest } = json, now = fromLayers(layers); were = now.were; json = { ...rest, format: 2, marks: now.marks }; }
  if (json?.format === 2 && Array.isArray(json.marks) && /"holes":|"shape":"cut"/.test(JSON.stringify(json.marks))) json = { ...json, marks: cutOuts(json.marks) };
  return { json, were };
}
