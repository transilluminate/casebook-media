/** pnpm schema: writes format/item.schema.json, so other tools, in any language, can check an item. (What one part says about another, such as a lead that isn't there, only schema.ts checks.) */
import fs from 'node:fs';
import { z } from 'zod';
import { itemSchema } from './schema.ts';
fs.writeFileSync(new URL('./item.schema.json', import.meta.url), JSON.stringify(z.toJSONSchema(itemSchema), null, 2) + '\n');
