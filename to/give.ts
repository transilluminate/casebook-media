/** pnpm give <id>: an item as YAML, for Casebook or anything else that reads the format (format/SPEC.md). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readItem } from '../format/store.ts';
import { toYaml } from './yaml.ts';

const id = process.argv[2] ?? '', { item, problems } = /^[a-z0-9-]+$/.test(id) ? readItem(path.join(fileURLToPath(new URL('..', import.meta.url)), 'items', id)) : { item: null, problems: ['say which item, like ecg-af-fast'] };
if (!item || problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
else process.stdout.write(toYaml(item));
