import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { Pages, answerMcp } from '../app/mcp.ts';
import { TOOLS, listed } from '../app/tools.ts';

/** Vite's end of the connection, and pages on it. */
const line = () => { const on: Record<string, (d: any, c: any) => void> = {}; return { ws: { on: (k: string, f: any) => { on[k] = f; } } as any, say: (k: string, d: any, c: any) => on[k]!(d, c) }; };
async function serve(work: (ask: (body: unknown, headers?: Record<string, string>, method?: string) => Promise<{ status: number; body: any }>, say: ReturnType<typeof line>['say']) => Promise<void>, patience = 500) {
  const l = line(), pages = new Pages(l.ws, patience), s = http.createServer((req, res) => void answerMcp(pages, req, res)); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); const port = (s.address() as { port: number }).port;
  const ask = (body: unknown, headers: Record<string, string> = {}, method = 'POST') => new Promise<{ status: number; body: any }>((ok, no) => { const r = http.request({ port, host: '127.0.0.1', path: '/mcp', method, headers: { 'content-type': 'application/json', ...headers } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode!, body: t ? JSON.parse(t) : null })); }); r.on('error', no); r.end(typeof body === 'string' ? body : JSON.stringify(body)); });
  try { await work(ask, l.say); } finally { s.closeAllConnections(); s.close(); }
}
const rpc = (method: string, params: object = {}, id: number | undefined = 1) => ({ jsonrpc: '2.0', ...(id !== undefined && { id }), method, params }), now = (v = '2026-07-28') => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': v, 'io.modelcontextprotocol/clientCapabilities': {} } }), heads = (method: string, name?: string, v = '2026-07-28') => ({ 'mcp-protocol-version': v, 'mcp-method': method, ...(name && { 'mcp-name': name }) });

test('an assistant of either age can connect, and is told what there is', () => serve(async (ask) => {
  const hi = await ask(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })); assert.equal(hi.body.result.protocolVersion, '2025-06-18'); assert.match(hi.body.result.instructions, /only a person can do/); assert.equal((await ask(rpc('initialize', { protocolVersion: '1999-01-01' }))).body.result.protocolVersion, '2025-11-25');
  const { id: _, ...told } = rpc('notifications/initialized'); assert.deepEqual(await ask(told), { status: 202, body: null });
  const d = await ask(rpc('server/discover', now()), heads('server/discover')); assert.equal(d.body.result.resultType, 'complete'); assert.equal(d.body.result.supportedVersions[0], '2026-07-28'); const l = await ask(rpc('tools/list', now()), heads('tools/list')); assert.equal(l.body.result.tools.length, TOOLS.length); assert.equal((await ask(rpc('tools/list'))).body.result.resultType, undefined);
  const old = await ask(rpc('tools/list', now('1900-01-01')), heads('tools/list', undefined, '1900-01-01')); assert.equal(old.status, 400); assert.equal(old.body.error.code, -32022); assert.ok(old.body.error.data.supported.includes('2025-11-25')); const odd = await ask(rpc('tools/list', now()), heads('tools/call')); assert.equal(odd.status, 400); assert.equal(odd.body.error.code, -32020); const none = await ask(rpc('no/such', now()), heads('no/such')); assert.equal(none.status, 404); assert.equal(none.body.error.code, -32601);
}));
test('nothing gets in from a page elsewhere, or by another name for this computer', () => serve(async (ask) => {
  assert.equal((await ask(rpc('tools/list'), { origin: 'https://example.com' })).status, 403); assert.equal((await ask(rpc('tools/list'), { origin: 'null' })).status, 403); assert.equal((await ask(rpc('tools/list'), { host: 'evil.example:80' })).status, 403);
  assert.equal((await ask('', {}, 'GET')).status, 405); assert.equal((await ask('not json')).status, 400); assert.equal((await ask([rpc('ping')])).status, 400);
}));
test('a call goes to the page looked at last, and its answer comes back; and it’s said if there isn’t one, or it goes', () => serve(async (ask, say) => {
  const call = (name = 'look') => ask(rpc('tools/call', { name, arguments: { grid: true } })), none = (await call()).body.result; assert.equal(none.isError, true); assert.match(none.content[0].text, /No page is open.*http:\/\/127\.0\.0\.1/);
  const page = (answer: any) => { const c = { sent: [] as any[], send: (k: string, d: any) => { c.sent.push([k, d]); if (answer) setTimeout(() => say('media:done', { id: d.id, ...answer }, c)); } }; return c; }, a = page({ text: 'from a' }), b = page({ text: 'from b', image: { data: 'AAAA', type: 'image/jpeg' } }), quiet = page(null);
  say('media:here', {}, a); say('media:here', {}, b); const got = (await call()).body.result; assert.deepEqual(got, { content: [{ type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }, { type: 'text', text: 'from b' }], isError: false }); assert.deepEqual(b.sent[0][1].args, { grid: true }); say('media:here', {}, a); assert.equal((await call()).body.result.content[0].text, 'from a');
  assert.equal((await call('no_such')).body.error.code, -32602); say('vite:client:disconnect', {}, a); assert.equal((await call()).body.result.content[1].text, 'from b');
  say('media:here', {}, quiet); const waiting = call(); await new Promise((ok) => setTimeout(ok, 60)); say('vite:client:disconnect', {}, quiet); assert.match((await waiting).body.result.content[0].text, /closed or reloaded/); say('media:here', {}, quiet); assert.match((await call()).body.result.content[0].text, /didn’t answer/);
}));
test('each tool says what it takes, in a schema of its own; and none can do what’s left to a person', () => {
  assert.equal(new Set(TOOLS.map((t) => t.name)).size, TOOLS.length); for (const t of TOOLS.map(listed)) { assert.match(t.name, /^[a-z_]{3,40}$/); assert.equal(t.inputSchema['type'], 'object'); assert.equal(t.inputSchema['additionalProperties'], false); assert.ok(t.description.length > 10); }
  const words = TOOLS.find((t) => t.name === 'set_words')!; assert.equal(words.input.safeParse({ checked: { by: 'me', on: '2026-01-01' } }).success, false); assert.ok(!TOOLS.some((t) => /^(redact|check|confirm|add_picture|delete_item)/.test(t.name)));
});
