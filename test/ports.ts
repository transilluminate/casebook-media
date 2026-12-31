import { createHash } from 'node:crypto';
import path from 'node:path';

/**
 * Two ports of this checkout's own, from its path, for the browser tests. Several copies are often tested at once, and on
 * shared ports one would be tried against another's code. Clear of 4748, where the app itself runs, of Casebook's (20000 and up), and of those handed out to anyone who asks.
 */
const own = 12000 + (createHash('sha256').update(path.dirname(import.meta.dirname)).digest().readUInt16BE() % 4000) * 2;
export const APP = `http://127.0.0.1:${own}`, DEMO = `http://127.0.0.1:${own + 1}/casebook-media/`;
