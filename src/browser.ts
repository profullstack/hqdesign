// Opens a project in headless Chrome over the DevTools protocol to measure it (lint) and screenshot it.
// No puppeteer: Chrome is whatever is installed, and Node's built-in WebSocket speaks the protocol.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import { tmpDir } from './paths.ts';

export interface Finding { level: 'error' | 'warn' | 'info'; rule: string; message: string; width: number }
export interface Rendered { width: number; findings: Finding[]; png?: Buffer; height: number }

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

export function findChrome(): string {
  const env = process.env.HQDESIGN_CHROME || process.env.CHROME_PATH;
  if (env) return env;
  const fixed = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
  for (const f of fixed) if (fs.existsSync(f)) return f;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']) {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' });
    const found = r.status === 0 && r.stdout.split('\n')[0].trim();
    if (found) return found;
  }
  throw new Error('Chrome or Chromium is needed to lint and screenshot a page. Install it, or set HQDESIGN_CHROME to its path.');
}

function serveDir(dir: string): Promise<{ url: string; close(): void }> {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname);
    let file = path.join(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => { server.close(); server.closeAllConnections?.(); } }));
  });
}

class Cdp {
  private ws: WebSocket;
  private id = 0;
  private waiting = new Map<number, { resolve(v: any): void; reject(e: Error): void }>();
  private listeners = new Set<(method: string, params: any, sessionId?: string) => void>();
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.waiting.has(m.id)) {
        const w = this.waiting.get(m.id)!;
        this.waiting.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
      } else if (m.method) for (const l of this.listeners) l(m.method, m.params, m.sessionId);
    });
    ws.addEventListener('close', () => { for (const w of this.waiting.values()) w.reject(new Error('Chrome closed')); this.waiting.clear(); });
  }
  static connect(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new Cdp(ws)));
      ws.addEventListener('error', () => reject(new Error('could not connect to Chrome')));
    });
  }
  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  once(method: string, sessionId: string, ms: number): Promise<any> {
    return new Promise((resolve, reject) => {
      const l = (m: string, p: any, s?: string) => { if (m === method && s === sessionId) { done(); resolve(p); } };
      const t = setTimeout(() => { done(); reject(new Error(`timed out waiting for the page to load`)); }, ms);
      const done = () => { clearTimeout(t); this.listeners.delete(l); };
      this.listeners.add(l);
    });
  }
  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

async function launch(): Promise<{ cdp: Cdp; stop(): void }> {
  const bin = findChrome();
  fs.mkdirSync(tmpDir(), { recursive: true });
  const profile = fs.mkdtempSync(path.join(tmpDir(), 'chrome-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--disable-extensions', '--mute-audio', '--disable-background-networking', 'about:blank'];
  if (process.env.HQDESIGN_NO_SANDBOX === '1' || process.getuid?.() === 0) args.unshift('--no-sandbox');
  const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const stop = () => { try { child.kill('SIGKILL'); } catch { /* gone */ } setTimeout(() => fs.rm(profile, { recursive: true, force: true }, () => {}), 300).unref(); };
  try {
    const wsUrl = await new Promise<string>((resolve, reject) => {
      let err = '';
      const t = setTimeout(() => reject(new Error('Chrome did not start within 20 seconds')), 20_000);
      child.stderr.on('data', (d) => {
        err += d;
        const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(t); resolve(m[1]); }
      });
      child.once('exit', () => { clearTimeout(t); reject(new Error(`Chrome exited before it was ready${/sandbox/i.test(err) ? ' (sandbox refused: set HQDESIGN_NO_SANDBOX=1)' : ''}: ${err.trim().split('\n').pop() || bin}`)); });
      child.once('error', (e) => { clearTimeout(t); reject(new Error(`could not run ${bin}: ${e.message}`)); });
    });
    return { cdp: await Cdp.connect(wsUrl), stop };
  } catch (e) { stop(); throw e; }
}

export interface RenderOpts { widths?: number[]; lint?: boolean; shot?: boolean; fullPage?: boolean; file?: string }

/** Load `dir/index.html` at each width; measure it, screenshot it, or both. */
export async function render(dir: string, opts: RenderOpts = {}): Promise<Rendered[]> {
  const widths = opts.widths?.length ? opts.widths : [375, 1280];
  const site = await serveDir(dir);
  let browser: Awaited<ReturnType<typeof launch>> | null = null;
  try {
    browser = await launch();
    const { cdp } = browser;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    // Without this the scrollbar takes 15px of a desktop viewport: a dark strip in shots, a narrower layout in lint.
    await cdp.send('Emulation.setScrollbarsHidden', { hidden: true }, sessionId).catch(() => {});
    const out: Rendered[] = [];
    for (const [i, width] of widths.entries()) {
      const height = width < 600 ? 812 : 800;
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 }, sessionId);
      const loaded = cdp.once('Page.loadEventFired', sessionId, 30_000);
      await cdp.send('Page.navigate', { url: site.url + (opts.file || '') }, sessionId);
      await loaded;
      await cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 250)))', awaitPromise: true }, sessionId);
      const r: Rendered = { width, findings: [], height: 0 };
      if (opts.lint !== false) {
        const res = await cdp.send('Runtime.evaluate', { expression: `(${lintInPage.toString()})(${JSON.stringify({ width, doc: i === 0 })})`, returnByValue: true }, sessionId);
        if (res.exceptionDetails) throw new Error('lint failed in the page: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
        r.findings = res.result.value;
      }
      const m = await cdp.send('Page.getLayoutMetrics', {}, sessionId);
      r.height = Math.ceil(m.cssContentSize.height);
      if (opts.shot) {
        const h = opts.fullPage === false ? height : Math.min(r.height, 9000);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.max(h, 200), scale: 1 } }, sessionId);
        r.png = Buffer.from(shot.data, 'base64');
      }
      out.push(r);
    }
    return out;
  } finally {
    browser?.cdp.close();
    browser?.stop();
    site.close();
  }
}

export function score(findings: Finding[]): number {
  let s = 100;
  for (const f of findings) s -= f.level === 'error' ? 12 : f.level === 'warn' ? 4 : 1;
  return Math.max(0, s);
}

// Runs inside the page. Keep it self-contained: it is sent to Chrome as source text.
function lintInPage(opts: { width: number; doc: boolean }): any[] {
  const out: any[] = [];
  const add = (level: string, rule: string, message: string) => out.push({ level, rule, message, width: opts.width });
  const sel = (el: any) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; else if (el.classList.length) s += '.' + [...el.classList].slice(0, 2).join('.'); return s; };
  const visible = (el: any) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const vw = document.documentElement.clientWidth;
  const all: any[] = [...document.body.querySelectorAll('*')];

  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) {
    const wide = all.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed'; });
    const inner = wide.filter((el) => !wide.some((o) => o !== el && el.contains(o))).slice(0, 4).map(sel);
    add('error', 'overflow', `the page scrolls sideways at ${opts.width}px (content is ${sw}px wide). Sticking out: ${inner.join(', ') || 'unknown'}`);
  }

  // Any CSS color (oklch, color-mix results, named) to RGBA, by painting it.
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const ctx: any = cv.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (c: string) => {
    if (cache.has(c)) return cache.get(c);
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data; const v = [d[0], d[1], d[2], d[3] / 255];
    cache.set(c, v); return v;
  };
  const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const dark = /dark/.test(getComputedStyle(document.documentElement).colorScheme) && !/light/.test(getComputedStyle(document.documentElement).colorScheme);
  const backdrop = (el: any): number[] | null => {
    const layers: number[][] = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' || cs.backdropFilter !== 'none' && cs.backdropFilter) return null; // gradient, image or glass: cannot measure
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
    }
    let bg = dark ? [18, 18, 18, 1] : [255, 255, 255, 1];
    for (const l of layers.reverse()) bg = over(l, bg);
    return bg;
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const bad = new Map(); let small = 0, smallest = 99, smallSel = '', unmeasured = 0; const sizes = new Set();
  for (let n: any = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.trim();
    const el = n.parentElement;
    if (text.length < 2 || !el || /^(script|style|noscript|title|option)$/i.test(el.tagName) || !visible(el)) continue;
    const cs: any = getComputedStyle(el);
    const px = parseFloat(cs.fontSize);
    sizes.add(Math.round(px));
    if (px < 12) { small++; if (px < smallest) { smallest = px; smallSel = sel(el); } }
    // Gradient-clipped and outlined display type has no single text color to measure.
    if (cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text' || parseFloat(cs.webkitTextStrokeWidth) > 0) continue;
    const bg = backdrop(el); if (!bg) { unmeasured++; continue; }
    // What is painted is the fill color when one is set, not `color`.
    const paint = rgba(cs.webkitTextFillColor || cs.color);
    if (paint[3] < 0.5) continue;
    const fg = over(paint, bg);
    const a = lum(fg), b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const large = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      const key = cs.color + '|' + bg.join(',');
      if (!bad.has(key)) bad.set(key, { ratio, need: large ? 3 : 4.5, where: sel(el), text: text.slice(0, 40) });
    }
  }
  for (const b of [...bad.values()].sort((x: any, y: any) => x.ratio - y.ratio).slice(0, 6)) add(b.ratio < 3 ? 'error' : 'warn', 'contrast', `low contrast ${(Math.floor(b.ratio * 100) / 100).toFixed(2)}:1 (needs ${b.need}:1) on ${b.where}: "${b.text}"`);
  if (small) add('warn', 'small-text', `${small} piece${small > 1 ? 's' : ''} of text under 12px (smallest ${smallest}px, at ${smallSel})`);
  if (opts.doc && unmeasured > 3) add('info', 'contrast-unmeasured', `${unmeasured} pieces of text sit on a gradient, image or glass background, where contrast cannot be measured: check them in the screenshot`);
  if (opts.doc && sizes.size > 12) add('info', 'type-scale', `${sizes.size} different font sizes in use; a tight page uses fewer than ten`);

  // Text cut off by its own box, or sticking out of the box that holds it.
  const clipped: string[] = [], spilled: string[] = [];
  for (const el of all) {
    if (!el.childNodes.length || ![...el.childNodes].some((n: any) => n.nodeType === 3 && n.nodeValue.trim().length > 1) || !visible(el) || el.closest('svg, pre, table')) continue;
    const cs = getComputedStyle(el);
    if (/hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 4 && cs.position !== 'absolute' && (cs.clipPath || 'none') === 'none') clipped.push(sel(el)); // skips screen-reader-only text, clipped on purpose
    const box = el.parentElement;
    if (box && box !== document.body && cs.position === 'static' && cs.display !== 'inline' && getComputedStyle(box).overflowX === 'visible' && el.scrollWidth > el.clientWidth + 2 && el.getBoundingClientRect().left + el.scrollWidth > box.getBoundingClientRect().right + 4) spilled.push(sel(el));
  }
  if (clipped.length) add('warn', 'text-clipped', `${clipped.length} piece${clipped.length > 1 ? 's' : ''} of text cut off at ${opts.width}px: ${[...new Set(clipped)].slice(0, 4).join(', ')}`);
  if (spilled.length) add('warn', 'text-spill', `text sticks out of its box at ${opts.width}px: ${[...new Set(spilled)].slice(0, 4).join(', ')}`);

  if (opts.width <= 480) {
    // Text links are exempt (they are spaced by the text around them); controls and button-like links are not.
    const tiny = [...document.querySelectorAll('a.button, a.icon-button, a.tile, button, input:not([type=hidden]), select')].filter((el: any) => {
      if (!visible(el) || el.disabled || el.closest('fieldset[disabled]')) return false;
      const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24;
    });
    const named = (el: any) => { const r = el.getBoundingClientRect(); const label = (el.textContent || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 24); return `${sel(el)}${label ? ` "${label}"` : ''} (${Math.round(r.width)}x${Math.round(r.height)}px)`; };
    if (tiny.length) add('warn', 'tap-target', `${tiny.length} tap target${tiny.length > 1 ? 's' : ''} smaller than 24px at ${opts.width}px: ${tiny.slice(0, 3).map(named).join(', ')}`);
  }

  if (opts.doc) {
    if (!document.title.trim()) add('error', 'title', 'the page has no <title>');
    if (!document.querySelector('meta[name=viewport]')) add('error', 'viewport', 'missing <meta name="viewport" content="width=device-width, initial-scale=1">');
    if (!document.documentElement.lang) add('warn', 'lang', 'the <html> element has no lang attribute');
    if (!document.querySelector('meta[name=description][content]')) add('warn', 'description', 'missing meta description');
    const h1 = document.querySelectorAll('h1').length;
    if (h1 !== 1) add('error', 'h1', `the page has ${h1} h1 elements; it needs exactly one`);
    let prev = 0; const skips: string[] = [];
    for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) { const l = Number(h.tagName[1]); if (prev && l > prev + 1) skips.push(`h${prev} to h${l} ("${(h.textContent || '').trim().slice(0, 30)}")`); prev = l; }
    if (skips.length) add('warn', 'heading-order', `heading levels skip: ${skips.slice(0, 3).join('; ')}`);
    const noAlt = document.querySelectorAll('img:not([alt])').length;
    if (noAlt) add('error', 'alt', `${noAlt} image${noAlt > 1 ? 's' : ''} without an alt attribute`);
    const unlabeled = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')].filter((el: any) => !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'));
    if (unlabeled.length) add('error', 'label', `${unlabeled.length} form control${unlabeled.length > 1 ? 's' : ''} without a label: ${unlabeled.slice(0, 3).map(sel).join(', ')}`);
    const remote = [...document.querySelectorAll('link[rel~=stylesheet][href], script[src], img[src], source[src], iframe[src], video[src]')].map((el: any) => el.getAttribute('href') || el.getAttribute('src')).filter((u) => /^(https?:)?\/\//.test(u));
    const remoteCss = [...document.querySelectorAll('style')].some((st) => /@import\s+(url\()?["']?https?:|url\(["']?https?:/.test(st.textContent || ''));
    if (remote.length || remoteCss) add('warn', 'external', `the page loads from other sites (${remote.slice(0, 3).join(', ') || 'CSS url()'}); it should be self-contained`);
    const body = document.body.innerText || '';
    if (/lorem ipsum|dolor sit amet/i.test(body)) add('error', 'placeholder', 'placeholder text (lorem ipsum) is on the page');
    if (/\u2014/.test(body)) add('info', 'em-dash', 'em dashes in the copy; house style uses commas, colons or periods');
    const dead = document.querySelectorAll('a[href="#"], a:not([href])').length;
    if (dead > 3) add('info', 'dead-links', `${dead} links go nowhere (href="#")`);

    const defined = new Set();
    const scan = (rules: any) => { for (const r of rules) { if (r.selectorText) for (const m of r.selectorText.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) defined.add(m[1]); if (r.cssRules) scan(r.cssRules); if (r.styleSheet) { try { scan(r.styleSheet.cssRules); } catch { /* unreadable import */ } } } };
    for (const sh of document.styleSheets) { try { scan(sh.cssRules); } catch { /* cross-origin sheet */ } }
    const unknown = new Set();
    for (const el of all) for (const c of el.classList) if (!defined.has(c)) unknown.add(c);
    if (unknown.size) add(unknown.size > 2 ? 'warn' : 'info', 'unknown-class', `${unknown.size} class name${unknown.size > 1 ? 's' : ''} with no CSS behind ${unknown.size > 1 ? 'them' : 'it'} (invented or misspelled): ${[...unknown].slice(0, 8).join(', ')}`);

    const own = [...document.querySelectorAll('style')].map((st) => st.textContent || '').join('\n') + [...document.querySelectorAll('[style]')].filter((el) => !el.closest('svg')).map((el: any) => el.getAttribute('style')).join('\n');
    const root = getComputedStyle(document.documentElement);
    const missing = [...new Set([...own.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((x) => x[1]))].filter((v) => !root.getPropertyValue(v).trim() && !new RegExp(v + '\\s*:').test(own));
    if (missing.length) add('warn', 'unknown-token', `${missing.length} CSS variable${missing.length > 1 ? 's' : ''} used but never defined (the declaration is ignored): ${missing.slice(0, 8).join(', ')}`);
    // Only declarations count: drop selectors so an id like #cafe is not read as a color.
    const hard = (own.replace(/[^{};]*\{/g, '{').match(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(/gi) || []).length;
    if (hard > 8) add('warn', 'hard-colors', `${hard} hard-coded colors in the page CSS; use the --pf-* tokens so the look stays in charge`);
    else if (hard) add('info', 'hard-colors', `${hard} hard-coded color${hard > 1 ? 's' : ''} in the page CSS; prefer --pf-* tokens`);
  }
  return out;
}

export const hostTmp = () => os.tmpdir();
