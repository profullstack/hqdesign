import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hqdesign-test-'));
process.env.HQDESIGN_HOME = path.join(tmp, 'home');
process.env.HQDESIGN_CONFIG = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { BUILTIN, listStyles, getStyle, saveStyle, removeStyle } = await import('../src/styles.ts');
const { compose, extractHtml, getKind, KINDS } = await import('../src/prompt.ts');
const projects = await import('../src/projects.ts');
const { call, ops } = await import('../src/ops.ts');
const { render, score, findChrome } = await import('../src/browser.ts');
const { renderToText } = await import('@profullstack/hqtui');
const { view, emptyState } = await import('../src/tui.ts');

const looks = JSON.parse(fs.readFileSync(path.join(projects.vendorSources().css, 'manifest.json'), 'utf8')).looks.values;

test('every built-in style is complete and names a real look', () => {
  assert.ok(BUILTIN.length >= 18);
  assert.equal(new Set(BUILTIN.map((s) => s.id)).size, BUILTIN.length);
  for (const s of BUILTIN) {
    for (const part of ['Direction:', 'Layout:', 'Typography:', 'Color:', 'Copy:', 'Avoid:']) assert.ok(s.prompt.includes(part), `${s.id} is missing "${part}"`);
    assert.ok(!s.prompt.includes('—'), `${s.id} has an em dash`);
    if (s.look) assert.ok(looks[s.look], `${s.id} names look "${s.look}" which @profullstack/css does not have`);
    for (const k of s.bestFor) getKind(k);
    assert.ok(s.summary.length > 20 && s.bestFor.length > 0);
  }
});

test('save a style from another, append to it, shadow a built-in and restore it', () => {
  const mine = saveStyle({ id: 'clarity-fintech', from: 'clarity', append: 'Audience: finance teams.' });
  assert.equal(mine.look, 'clarity');
  assert.ok(mine.prompt.startsWith(getStyle('clarity').prompt) && mine.prompt.endsWith('Audience: finance teams.'));
  assert.equal(mine.category, 'Mine');
  assert.ok(listStyles().some((s) => s.id === 'clarity-fintech' && s.custom));

  const changed = saveStyle({ id: 'swiss', prompt: 'Direction: only tables.' });
  assert.equal(changed.category, 'Magazine');
  assert.equal(getStyle('swiss').prompt, 'Direction: only tables.');
  assert.equal(listStyles().filter((s) => s.id === 'swiss').length, 1);
  assert.deepEqual(removeStyle('swiss'), { removed: 'swiss', restored: true });
  assert.ok(getStyle('swiss').prompt.includes('Typographic') || getStyle('swiss').prompt.includes('grid'));
  assert.throws(() => removeStyle('swiss'), /not a saved style/);
  assert.throws(() => saveStyle({ id: 'Bad Id', prompt: 'x' }), /style id/);
  assert.throws(() => saveStyle({ id: 'empty' }), /needs a prompt/);
  removeStyle('clarity-fintech');
});

test('the composed prompt carries the look, the contract, the style and the brief', () => {
  const p = compose({ style: getStyle('midnight'), kind: getKind('landing'), brief: 'A page for Acme Deploy.' });
  assert.ok(p.system.includes('data-look="midnight"'));
  assert.ok(p.system.includes('vendor/css/looks.css') && p.system.includes('vendor/modern-css/modern.css'));
  assert.ok(p.system.includes('--pf-color-ink') && p.system.includes('.subgrid-cards'));
  assert.ok(p.user.includes('STYLE: Midnight SaaS') && p.user.includes('A page for Acme Deploy.') && p.user.includes('PAGE: Landing page'));
  const plain = compose({ style: getStyle('operator'), kind: getKind('dashboard'), brief: 'x' });
  assert.ok(plain.system.includes('data-theme="dark"') && !plain.system.includes('looks.css'));
  const rev = compose({ style: getStyle('docs'), kind: getKind('docs'), brief: 'x', current: '<html></html>', findings: ['[375px] page scrolls sideways'], instructions: 'bigger headline' });
  assert.ok(rev.user.includes('PROBLEMS MEASURED') && rev.user.includes('bigger headline') && rev.user.includes('scrolls sideways'));
  assert.equal(KINDS.length, 8);
});

test('extractHtml unwraps fences and chatter, and refuses a cut-off page', () => {
  const doc = '<!doctype html>\n<html lang="en"><body><h1>Hi</h1></body></html>';
  assert.equal(extractHtml('Here you go:\n```html\n' + doc + '\n```\nEnjoy!'), doc + '\n');
  assert.equal(extractHtml('<html><body></body></html> trailing'), '<!doctype html>\n<html><body></body></html>\n');
  assert.throws(() => extractHtml('<!doctype html><html><body><p>cut'), /cut off/);
  assert.throws(() => extractHtml('I cannot do that.'), /did not return/);
});

test('projects: create, write versions, read, restore, export, remove', async () => {
  const p = await call('project_create', { name: 'demo', style: 'clarity', brief: 'Waitlist for a cold brew club.' });
  assert.equal(p.kind, 'landing');
  assert.ok(fs.existsSync(path.join(p.dir, 'vendor/css/profullstack.css')) && fs.existsSync(path.join(p.dir, 'vendor/css/looks.css')) && fs.existsSync(path.join(p.dir, 'vendor/modern-css/modern.css')));
  await assert.rejects(() => call('read', { name: 'demo' }), /no page yet/);
  await assert.rejects(() => call('project_create', { name: 'demo', style: 'clarity', brief: 'x' }), /already exists/);
  await assert.rejects(() => call('project_create', { name: 'x', style: 'nope', brief: 'x' }), /no style/);
  await assert.rejects(() => call('project_create', { name: '../x', style: 'clarity', brief: 'x' }), /project name/);
  await call('write', { name: 'demo', html: '<!doctype html><html lang="en"><body>one</body></html>', note: 'first' });
  const two = await call('write', { name: 'demo', html: '<!doctype html><html lang="en"><body>two</body></html>' });
  assert.equal(two.current, 2);
  assert.ok((await call('read', { name: 'demo' })).html.includes('two'));
  assert.ok((await call('read', { name: 'demo', version: 1 })).html.includes('one'));
  const back = await call('restore', { name: 'demo', version: 1 });
  assert.equal(back.current, 3);
  assert.ok((await call('read', { name: 'demo' })).html.includes('one'));
  await assert.rejects(() => call('write', { name: 'demo', html: 'not html' }), /not an HTML document/);

  const up = await call('project_update', { name: 'demo', stylePrompt: 'Direction: mine.' });
  assert.equal(projects.effectiveStyle(up).prompt, 'Direction: mine.');
  assert.equal(projects.effectiveStyle(await call('project_update', { name: 'demo', stylePrompt: null })).prompt, getStyle('clarity').prompt);

  const out = await call('export', { name: 'demo', to: path.join(tmp, 'out') });
  assert.ok(fs.existsSync(path.join(out.dir, 'index.html')) && fs.existsSync(path.join(out.dir, 'vendor/css/tokens.css')));
  assert.equal((await call('projects')).length, 1);
  await call('project_remove', { name: 'demo' });
  assert.equal((await call('projects')).length, 0);
});

test('ops validate their arguments and every op has a description', async () => {
  await assert.rejects(() => call('nope'), /unknown operation/);
  await assert.rejects(() => call('style_get', {}), /id/);
  for (const [name, o] of Object.entries(ops)) assert.ok(o.description.length > 20, name);
  const p = await call('prompt', { style: 'terminal', brief: 'A CLI called zap.' });
  assert.ok(p.system.includes('data-look="terminal"') && p.user.includes('zap'));
});

const BAD = `<!doctype html><html><head><meta charset="utf-8"><style>.wide{width:1500px}.dim{color:#bbb;background:#fff}.tiny{font-size:9px}.x{color:var(--pf-color-nope)}</style></head>
<body><h1>One</h1><h1>Two</h1><h4>Skipped</h4><div class="wide">wide block</div><p class="dim">faint text here</p><p class="tiny">tiny text</p>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><input type="email"><p class="tw-flex made-up">lorem ipsum dolor sit amet</p></body></html>`;
const GOOD = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Good</title><meta name="description" content="A good page.">
<link rel="stylesheet" href="vendor/css/profullstack.css"><link rel="stylesheet" href="vendor/modern-css/modern.css"></head>
<body><main class="container stack"><h1>Good page</h1><h2>Section</h2><p>Readable text on the house theme.</p><ol class="steps"><li>One</li><li>Two</li></ol>
<form class="stack"><label for="e">Email</label><input id="e" type="email"><button>Join</button></form></main></body></html>`;

let chrome = true;
try { findChrome(); } catch { chrome = false; }

test('lint measures real problems in Chrome and passes a clean page', { skip: !chrome && 'no Chrome on this machine' }, async () => {
  const bad = projects.create({ name: 'bad', style: 'docs', brief: 'x' });
  projects.putHtml('bad', BAD, { source: 'agent' });
  const r = await call('lint', { name: 'bad' });
  const rules = new Set(r.findings.map((f: any) => f.rule));
  for (const want of ['overflow', 'h1', 'heading-order', 'alt', 'label', 'title', 'viewport', 'lang', 'description', 'placeholder', 'unknown-class', 'unknown-token', 'small-text', 'contrast']) assert.ok(rules.has(want), `missing rule "${want}" in ${[...rules].join(', ')}`);
  assert.ok(r.findings.find((f: any) => f.rule === 'overflow').message.includes('div.wide'));
  assert.ok(r.findings.find((f: any) => f.rule === 'unknown-class').message.includes('made-up'));
  assert.ok(r.score < 40 && r.errors >= 5);
  assert.equal(projects.get('bad').versions.at(-1)!.score, r.score);

  projects.create({ name: 'good', style: 'docs', brief: 'x' });
  projects.putHtml('good', GOOD, { source: 'agent' });
  const g = await call('lint', { name: 'good' });
  assert.deepEqual(g.findings.filter((f: any) => f.level !== 'info'), [], JSON.stringify(g.findings, null, 1));
  assert.ok(g.score >= 97);

  const shot = await call('shoot', { name: 'good', width: 375 });
  assert.equal(Buffer.from(shot.base64, 'base64').subarray(1, 4).toString(), 'PNG');
  assert.ok(fs.existsSync(shot.path));
  const [one] = await render(bad.dir, { widths: [1280], lint: true });
  assert.ok(score(one.findings) < 60);
});

test('the dashboard shows styles, the selected prompt and projects', () => {
  const state = emptyState();
  state.styles = listStyles();
  state.prompt = getStyle('clarity').prompt;
  state.projects = [{ name: 'brew', style: 'clarity', kind: 'waitlist', brief: 'Cold brew waitlist.', dir: '/x/brew', versions: [{ n: 1, score: 96 }] }];
  const h = { selectStyle() {}, selectProject() {} };
  const text = renderToText(({ ui, theme }: any) => view(ui, theme, state, h), { width: 140, height: 44 });
  for (const want of ['hqdesign', 'clarity', 'High converting', 'Direction:', 'brew', '96', 'n new']) assert.ok(text.includes(want), `missing "${want}"\n${text}`);
  state.focus = 'projects';
  state.lint.brew = { score: 96, errors: 0, warnings: 1, notes: 0, findings: [{ level: 'warn', width: 375, message: 'low contrast 4.1:1' }] };
  const t2 = renderToText(({ ui, theme }: any) => view(ui, theme, state, h), { width: 140, height: 44 });
  assert.ok(t2.includes('score 96/100') && t2.includes('low contrast') && t2.includes('Cold brew waitlist.'), t2);
  state.modal = { kind: 'new', style: 'clarity', name: { value: 'x', cursor: 1 }, brief: { value: '', cursor: 0 }, focus: 0, error: '' };
  assert.ok(renderToText(({ ui, theme }: any) => view(ui, theme, state, h), { width: 140, height: 44 }).includes('New project in clarity'));
});
