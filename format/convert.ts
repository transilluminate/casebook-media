/** pnpm convert: rewrites any item kept in an older form. Reading one doesn't need this: it's upgraded as it's read, and written anew when it's next saved. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convert, itemDirs } from './store.ts';
for (const dir of itemDirs(fileURLToPath(new URL('..', import.meta.url)))) if (convert(dir)) console.log(`${path.basename(dir)}: converted`);
