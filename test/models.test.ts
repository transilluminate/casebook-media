import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { FROM, PARTS, get, state } from '../app/models.ts';

test('a download is checked before it is kept, and says what went wrong', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casebook-media-')), good = Buffer.from('a model, honest'), server = http.createServer((q, r) => { if (q.url === '/gone') { r.statusCode = 404; r.end(); } else r.end(q.url === '/changed' ? Buffer.from('a model, h0nest') : q.url === '/long' ? Buffer.concat([good, good]) : good); });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const from = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, part = (file: string) => [{ file, bytes: good.length, sha256: createHash('sha256').update(good).digest('hex') }];
  for (const [file, why] of [['changed', /isn’t the file/], ['long', /isn’t the file/], ['gone', /404/]] as const) { await get(dir, 'light', from, part(file)); assert.match(state(dir, 'light').error, why); assert.equal(fs.existsSync(path.join(dir, file)), false, file); }
  await get(dir, 'light', from, part('good')); assert.equal(state(dir, 'light').error, ''); assert.deepEqual(fs.readFileSync(path.join(dir, 'good')), good);
  await get(dir, 'light', 'http://127.0.0.1:1/', part('other')); assert.match(state(dir, 'light').error, /no connection/);
  server.close(); fs.rmSync(dir, { recursive: true });
});
test('each model comes from one fixed version', () => { for (const from of Object.values(FROM)) assert.match(from, /\/resolve\/[0-9a-f]{40}\//); for (const p of Object.values(PARTS).flat()) assert.match(p.sha256, /^[0-9a-f]{64}$/); });
