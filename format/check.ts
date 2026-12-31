/** pnpm check: every item is well formed, and its files are the ones its marks were drawn on. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { itemDirs, readItem } from './store.ts';
import { drawn, labelsOf } from './tree.ts';

let bad = 0;
for (const dir of itemDirs(fileURLToPath(new URL('..', import.meta.url)))) {
  const { item, problems } = readItem(dir), labels = item ? labelsOf(item) : [], shapes = item ? drawn(item.marks).filter((d) => !d.of) : [];
  console.log(`${problems.length ? '✗' : '✓'} ${path.basename(dir)}${item ? `: ${item.kind}, ${labels.length} labels, ${shapes.length} shapes${shapes.some((s) => s.n === null) ? ` (${shapes.filter((s) => s.n === null).length} without a label)` : ''}, ${item.licence}, ${item.checked ? `checked by ${item.checked.by}` : 'marks not checked'}` : ''}`);
  for (const p of problems) console.log(`    ${p}`);
  bad += problems.length;
}
process.exitCode = bad ? 1 : 0;
