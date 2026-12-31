/** An item as YAML: the same names and the same tree as its item.json, each point and range on one line, so it can be read, and changed, by a person. */
import { Document, visit, isScalar } from 'yaml';
import type { Item } from '../format/schema.ts';

export function toYaml(item: Item): string {
  const doc = new Document(item);
  // Lists of numbers, and lists of points, go across the page.
  visit(doc, { Seq(_, s) { const flat = (x: any): boolean => isScalar(x) ? typeof x.value === 'number' || (typeof x.value === 'string' && x.value.length < 8) : !!x?.items?.length && !('key' in x.items[0]) && x.items.every(flat); if (s.items.length && s.items.every(flat)) s.flow = true; } });
  return doc.toString({ lineWidth: 0 });
}
