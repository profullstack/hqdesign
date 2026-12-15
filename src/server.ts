// HTTP API + web app + MCP endpoint in one process. Bound to this machine by default and guarded by a key.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { getRequestListener } from '@hono/node-server';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ops, call } from './ops.ts';
import { buildMcp } from './mcp.ts';
import { configDir, ensureDirs, projectDir } from './paths.ts';
import { vendorSources } from './projects.ts';
import * as projects from './projects.ts';
import * as design from './design.ts';
import { VERSION } from './version.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const webRoot = path.resolve(here, '..', 'web');
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

export function serverKey(): string {
  if (process.env.HQDESIGN_KEY) return process.env.HQDESIGN_KEY;
  ensureDirs();
  const f = path.join(configDir(), 'key');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const k = crypto.randomBytes(24).toString('base64url');
  fs.mkdirSync(configDir(), { recursive: true });
  fs.writeFileSync(f, k + '\n', { mode: 0o600 });
  return k;
}
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function sendFile(root: string, rel: string, headers: Record<string, string> = {}): Response | null {
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return new Response(fs.readFileSync(file), { headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', ...headers } });
}

export interface Job { id: string; op: string; name?: string; state: 'running' | 'done' | 'failed'; progress: string; startedAt: string; result?: unknown; error?: string }

export async function startServer(o: { port?: number; host?: string } = {}) {
  const key = serverKey();
  // The preview link is a read-only capability, separate from the key: a generated page runs in a
  // sandboxed frame and never sees the key.
  const preview = crypto.createHash('sha256').update('preview:' + key).digest('base64url').slice(0, 24);
  const vend = vendorSources();
  const vendors: Record<string, string> = { css: vend.css, 'modern-css': vend.modern };
  const jobs = new Map<string, Job>();

  const app = new Hono();
  app.onError((e, c) => c.json({ error: e.message || String(e) }, /^(no |unknown)/.test(e.message) ? 404 : 400));
  app.get('/api/health', (c) => c.json({ ok: true, name: 'hqdesign', version: VERSION }));
  app.use('/api/v1/*', async (c, next) => {
    const h = c.req.header('authorization') || '';
    const given = h.startsWith('Bearer ') ? h.slice(7) : c.req.query('key') || '';
    if (!given || !same(given, key)) return c.json({ error: 'unauthorized: send the hqdesign key as "Authorization: Bearer <key>"' }, 401);
    await next();
  });

  // Slow ops (a model writing a page, Chrome measuring it) run as jobs the caller polls.
  function startJob(opName: string, args: any): Job {
    const job: Job = { id: crypto.randomBytes(8).toString('hex'), op: opName, name: args?.name, state: 'running', progress: 'starting', startedAt: new Date().toISOString() };
    jobs.set(job.id, job);
    if (jobs.size > 200) jobs.delete(jobs.keys().next().value!);
    call(opName, args, { onProgress: (p) => { job.progress = p.detail ? `${p.stage}: ${p.detail}` : p.stage; } })
      .then((r) => { job.state = 'done'; job.progress = 'done'; job.result = opName === 'shoot' ? { ...(r as any), base64: undefined } : r; })
      .catch((e) => { job.state = 'failed'; job.error = e.message || String(e); });
    return job;
  }

  const v1 = new Hono();
  v1.get('/ops', (c) => c.json(Object.entries(ops).map(([name, x]) => ({ name, description: x.description, write: x.write, slow: !!x.slow }))));
  v1.get('/meta', (c) => c.json({ version: VERSION, preview: `/p/${preview}/`, providers: { c0mpute: !!process.env.C0MPUTE_API_KEY, openai: !!process.env.OPENAI_API_KEY, anthropic: !!process.env.ANTHROPIC_API_KEY } }));
  v1.post('/rpc', async (c) => {
    const b = await c.req.json();
    if (ops[b.op]?.slow && b.wait !== true) return c.json({ job: startJob(b.op, b.args) }, 202);
    return c.json({ result: await call(b.op, b.args) });
  });
  v1.get('/jobs/:id', (c) => { const j = jobs.get(c.req.param('id')); return j ? c.json(j) : c.json({ error: 'no such job' }, 404); });
  v1.get('/styles', async (c) => c.json(await call('styles', {})));
  v1.get('/styles/:id', async (c) => c.json(await call('style_get', { id: c.req.param('id') })));
  v1.put('/styles/:id', async (c) => c.json(await call('style_save', { ...(await c.req.json()), id: c.req.param('id') })));
  v1.delete('/styles/:id', async (c) => c.json(await call('style_remove', { id: c.req.param('id') })));
  v1.get('/kinds', async (c) => c.json(await call('kinds', {})));
  v1.post('/prompt', async (c) => c.json(await call('prompt', await c.req.json())));
  v1.get('/projects', (c) => c.json(projects.list()));
  v1.post('/projects', async (c) => c.json(await call('project_create', await c.req.json()), 201));
  v1.get('/projects/:name', (c) => c.json(projects.get(c.req.param('name'))));
  v1.patch('/projects/:name', async (c) => c.json(await call('project_update', { ...(await c.req.json()), name: c.req.param('name') })));
  v1.delete('/projects/:name', (c) => c.json(projects.remove(c.req.param('name'))));
  v1.get('/projects/:name/html', (c) => c.text(projects.readHtml(c.req.param('name'), Number(c.req.query('version')) || undefined)));
  v1.put('/projects/:name/html', async (c) => c.json(projects.putHtml(c.req.param('name'), await c.req.text(), { source: 'agent', note: c.req.query('note') || undefined })));
  v1.get('/projects/:name/shot.png', async (c) => {
    const s = await design.shoot(c.req.param('name'), { width: Number(c.req.query('width')) || undefined, fullPage: c.req.query('fullPage') !== '0' });
    return new Response(Buffer.from(s.base64, 'base64'), { headers: { 'content-type': 'image/png', 'cache-control': 'no-store' } });
  });
  v1.post('/projects/:name/:action', async (c) => {
    const action = c.req.param('action').replace(/-/g, '_');
    if (!ops[action] || !('name' in ops[action].schema.shape)) return c.json({ error: `unknown action "${action}"` }, 404);
    const args = { ...(await c.req.json().catch(() => ({}))), name: c.req.param('name') };
    if (ops[action].slow && c.req.query('wait') !== '1') return c.json({ job: startJob(action, args) }, 202);
    return c.json(await call(action, args));
  });
  app.route('/api/v1', v1);

  app.get('/p/:token/:name/*', (c) => {
    if (!same(c.req.param('token'), preview)) return c.text('not found', 404);
    const rel = c.req.path.split('/').slice(4).join('/') || 'index.html';
    let dir: string;
    try { projects.get(c.req.param('name')); dir = projectDir(c.req.param('name')); } catch { return c.text('not found', 404); }
    // A generated page is untrusted markup: no scripts reaching out, no framing the app.
    // The frame is sandboxed (opaque origin), where 'self' matches nothing: name this server instead.
    const self = new URL(c.req.url).origin;
    return sendFile(dir, rel, { 'content-security-policy': `default-src ${self} data: blob:; style-src ${self} 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'`, 'cache-control': 'no-store' }) || c.text('no page yet', 404);
  });
  app.get('/vendor/:pkg/*', (c) => {
    const root = vendors[c.req.param('pkg')];
    return (root && sendFile(root, c.req.path.split('/').slice(3).join('/'))) || c.notFound();
  });
  app.get('*', (c) => sendFile(webRoot, c.req.path === '/' ? 'index.html' : c.req.path.slice(1)) || sendFile(webRoot, 'index.html') || c.notFound());

  const listener = getRequestListener(app.fetch);
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://x');
    if (u.pathname !== '/mcp') return listener(req, res);
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', 'authorization, content-type, mcp-session-id, mcp-protocol-version');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const h = req.headers.authorization || '';
    const given = h.startsWith('Bearer ') ? h.slice(7) : u.searchParams.get('key') || '';
    if (!given || !same(given, key)) { res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer' }).end(JSON.stringify({ error: 'unauthorized' })); return; }
    if (req.method !== 'POST') { res.writeHead(405, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null })); return; }
    try {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      const mcp = buildMcp();
      res.on('close', () => { transport.close(); mcp.close(); });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e: any) {
      if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32700, message: e.message }, id: null }));
    }
  });

  const hostName = o.host || '127.0.0.1';
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(o.port ?? 4747, hostName, resolve); });
  const actual = (server.address() as AddressInfo).port;
  const url = `http://${hostName === '0.0.0.0' || hostName === '::' ? 'localhost' : hostName}:${actual}`;
  return { server, url, key, close: () => new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections?.(); }) };
}
