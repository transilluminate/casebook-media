/**
 * The way in for an assistant on this computer: MCP, at /mcp. It only passes things on. A call goes to the page someone
 * has open, down the connection Vite already keeps to it, and what the page answers comes back. The page does the work.
 * It speaks the version of 2026-07-28, where each request stands alone, and those before it, which begin by shaking hands.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer, WebSocketClient } from 'vite';
import { GUIDE, TOOLS, listed, type Result } from './tools.ts';

const NOW = '2026-07-28', BEFORE = ['2025-11-25', '2025-06-18', '2025-03-26'], ME = { name: 'casebook-media', title: 'Casebook Media', version: '1.0.0' }, META = 'io.modelcontextprotocol/';
/** Tracing on a slow computer can take a while. Nothing should take longer. */
const PATIENCE = 180_000;

/** The pages open now, the one looked at last at the end, and what's been asked of them. */
export class Pages {
  private open: WebSocketClient[] = []; private asked = new Map<number, { to: WebSocketClient; done: (r: Result) => void }>(); private n = 0; private patience: number;
  constructor(ws: ViteDevServer['ws'], patience = PATIENCE) {
    this.patience = patience; const drop = (c: WebSocketClient) => { this.open = this.open.filter((x) => x !== c); };
    ws.on('media:here', (_: unknown, c: WebSocketClient) => { drop(c); this.open.push(c); });
    ws.on('media:done', ({ id, ...r }: Result & { id: number }) => { this.asked.get(id)?.done(r); });
    ws.on('vite:client:disconnect', (_: unknown, c: WebSocketClient) => { drop(c); for (const a of this.asked.values()) if (a.to === c) a.done({ text: 'The page was closed or reloaded before it answered. Look before trying again: it may have been done.', wrong: true }); });
  }
  ask(name: string, args: unknown, address: string): Promise<Result> {
    const to = this.open.at(-1); if (!to) return Promise.resolve({ text: `No page is open to work in. Open ${address} in a browser, then try again.`, wrong: true });
    const id = ++this.n; return new Promise((ok) => {
      const late = setTimeout(() => done({ text: 'The page didn’t answer. If its tab is hidden, or its computer asleep, that could be why.', wrong: true }), this.patience), done = (r: Result) => { clearTimeout(late); this.asked.delete(id); ok(r); };
      this.asked.set(id, { to, done }); to.send('media:call', { id, name, args });
    });
  }
}

export async function answerMcp(pages: Pages, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const send = (code: number, what?: object) => { res.writeHead(code, { ...(what && { 'content-type': 'application/json' }), 'cache-control': 'no-store' }); res.end(what && JSON.stringify(what)); }, host = req.headers.host ?? '', origin = req.headers.origin;
  let id: unknown = null; const no = (code: number, status: number, message: string, data?: object) => send(status, { jsonrpc: '2.0', id, error: { code, message, ...(data && { data }) } });
  // Not for a page elsewhere, open in the same browser. An assistant that isn't in one sends no origin.
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || (origin !== undefined && origin !== `http://${host}`)) return no(-32600, 403, 'Not from there');
  if (req.method !== 'POST') { res.setHeader('allow', 'POST'); return no(-32600, 405, 'Only POST'); }
  let m: any; try { const parts: Buffer[] = []; let size = 0; for await (const p of req as AsyncIterable<Buffer>) { if ((size += p.length) > 8e6) return no(-32600, 413, 'Too big'); parts.push(p); } m = JSON.parse(Buffer.concat(parts).toString()); } catch { return no(-32700, 400, 'Not JSON'); }
  if (!m || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return no(-32600, 400, 'Not a request'); if (m.id === undefined || m.id === null) return send(202); id = m.id;
  const p = m.params ?? {}, header = (k: string) => { const h = req.headers[k]; return typeof h === 'string' ? h : undefined; }, wants = p._meta?.[`${META}protocolVersion`] as string | undefined, modern = wants !== undefined;
  if (modern) {
    if (wants !== NOW) return no(-32022, 400, 'Unsupported protocol version', { supported: [NOW, ...BEFORE], requested: wants });
    if (header('mcp-protocol-version') !== wants || header('mcp-method') !== m.method || (m.method === 'tools/call' && header('mcp-name') !== p.name)) return no(-32020, 400, 'The headers don’t match the request');
  }
  const ok = (result: object) => send(200, { jsonrpc: '2.0', id, result: { ...(modern && { resultType: 'complete', _meta: { [`${META}serverInfo`]: ME } }), ...result } }), kept = modern ? { ttlMs: 60_000, cacheScope: 'private' } : {};
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: BEFORE.includes(p.protocolVersion) ? p.protocolVersion : BEFORE[0], capabilities: { tools: {} }, serverInfo: ME, instructions: GUIDE });
    case 'server/discover': return ok({ supportedVersions: [NOW, ...BEFORE], capabilities: { tools: {} }, instructions: GUIDE, ...kept });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS.map(listed), ...kept });
    case 'tools/call': {
      if (!TOOLS.some((t) => t.name === p.name)) return no(-32602, 200, `Unknown tool: ${p.name}`);
      const { text, image, wrong } = await pages.ask(p.name, p.arguments ?? {}, `http://${host}/`);
      return ok({ content: [...(image ? [{ type: 'image', data: image.data, mimeType: image.type }] : []), { type: 'text', text }], isError: !!wrong });
    }
    default: return no(-32601, modern ? 404 : 200, `No such method: ${m.method}`);
  }
}
