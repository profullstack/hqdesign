#!/usr/bin/env node
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { Command } from 'commander';
import { call } from './ops.ts';
import { VERSION } from './version.ts';

const program = new Command();
program.name('hqdesign').description('Design web pages in code from a library of style prompts. CLI, TUI, MCP, API and web app in one binary.').version(VERSION)
  .option('--json', 'print JSON');

const json = () => !!program.opts().json;
const out = (v: unknown) => console.log(JSON.stringify(v, null, 2));
const progress = (p: { stage: string; detail?: string }) => { if (!json()) console.error(`  ${p.stage}${p.detail ? ': ' + p.detail : ''}`); };
const act = (fn: (...a: any[]) => Promise<void>) => async (...a: any[]) => {
  try { await fn(...a); } catch (e: any) { console.error(`hqdesign: ${e.message || e}`); process.exitCode = 1; }
};
function table(rows: string[][]) {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  for (const r of rows) console.log(r.map((c, i) => (c ?? '').padEnd(w[i])).join('  ').trimEnd());
}
/** A value, or "@file" to read it from a file, or "-" for stdin. */
const text = (v?: string) => (v === undefined ? undefined : v === '-' ? fs.readFileSync(0, 'utf8') : v.startsWith('@') ? fs.readFileSync(v.slice(1), 'utf8') : v);
const aiOpts = (c: Command) => c.option('--provider <name>', 'only this provider: c0mpute, openai or anthropic').option('--model <id>', 'model id for that provider');
const showProject = (p: any) => {
  if (json()) return out(p);
  console.log(`${p.name}  ${p.style} / ${p.kind}  ${p.versions.length} version${p.versions.length === 1 ? '' : 's'}${p.versions.at(-1)?.score !== undefined ? `  score ${p.versions.at(-1).score}` : ''}`);
  console.log(`  ${p.dir}/index.html`);
};
function showLint(r: any) {
  if (json()) return out(r);
  console.log(`${r.name} v${r.version}: score ${r.score}/100  (${r.errors} errors, ${r.warnings} warnings, ${r.notes} notes)`);
  const mark: Record<string, string> = { error: 'x', warn: '!', info: '-' };
  for (const f of r.findings) console.log(`  ${mark[f.level]} [${f.width}px] ${f.rule}: ${f.message}`);
}

program.command('styles').description('list the style library').option('-c, --category <name>').action(act(async (o) => {
  const s = await call('styles', { category: o.category });
  if (json()) return out(s);
  table([['ID', 'NAME', 'CATEGORY', 'LOOK', 'SUMMARY'], ...s.map((x: any) => [x.id + (x.custom ? '*' : ''), x.name, x.category, x.look || '-', x.summary])]);
  if (s.some((x: any) => x.custom)) console.log('\n* saved by you');
}));

const style = program.command('style').description('show, change or save a style prompt');
style.command('show <id>').description('print a style and its prompt').action(act(async (id) => {
  const s = await call('style_get', { id });
  if (json()) return out(s);
  console.log(`${s.name} (${s.id})  ${s.category}  look: ${s.look || 'house theme'}  best for: ${s.bestFor.join(', ')}\n${s.summary}\n\n${s.prompt}`);
}));
style.command('save <id>').description('save a style of your own, starting from another')
  .option('-f, --from <style>', 'style to start from').option('-n, --name <name>').option('-p, --prompt <text|@file|->', 'the full prompt')
  .option('-a, --append <text>', 'add a line to the prompt').option('--look <look>', 'data-look from @profullstack/css ("none" for the house theme)')
  .option('--theme <theme>', 'light | dark | auto').option('--summary <text>').option('--category <name>')
  .action(act(async (id, o) => {
    const s = await call('style_save', { id, from: o.from, name: o.name, prompt: text(o.prompt), append: o.append, look: o.look === 'none' ? null : o.look, theme: o.theme, summary: o.summary, category: o.category });
    json() ? out(s) : console.log(`saved style "${s.id}"${s.base ? ` (from ${s.base})` : ''}. Use it: hqdesign new <project> --style ${s.id} --brief "..."`);
  }));
style.command('edit <id>').description('open a style prompt in $EDITOR and save the result as yours').option('--as <newId>', 'save under a new id').action(act(async (id, o) => {
  const s = await call('style_get', { id });
  const f = `${process.env.TMPDIR || '/tmp'}/hqdesign-style-${process.pid}.txt`;
  fs.writeFileSync(f, s.prompt + '\n');
  await new Promise<void>((resolve, reject) => spawn(process.env.EDITOR || 'vi', [f], { stdio: 'inherit' }).on('exit', (c) => (c ? reject(new Error('editor exited with an error')) : resolve())).on('error', reject));
  const next = fs.readFileSync(f, 'utf8').trim(); fs.rmSync(f, { force: true });
  if (next === s.prompt.trim()) return console.log('no changes');
  const saved = await call('style_save', { id: o.as || id, from: id, prompt: next });
  console.log(`saved style "${saved.id}"`);
}));
style.command('rm <id>').description('delete a saved style (a changed built-in goes back to the original)').action(act(async (id) => {
  const r = await call('style_remove', { id });
  json() ? out(r) : console.log(r.restored ? `"${id}" is back to the built-in` : `removed "${id}"`);
}));

program.command('kinds').description('list page kinds').action(act(async () => {
  const k = await call('kinds');
  json() ? out(k) : table([['KIND', 'NAME', 'CONTAINS'], ...k.map((x: any) => [x.id, x.name, x.recipe])]);
}));

program.command('prompt').description('print the full design prompt for any agent to follow (no model is called)')
  .requiredOption('-s, --style <id>').requiredOption('-b, --brief <text|@file|->').option('-k, --kind <kind>').option('--style-prompt <text|@file>', 'reword the style for this one use')
  .action(act(async (o) => {
    const p = await call('prompt', { style: o.style, kind: o.kind, brief: text(o.brief), stylePrompt: text(o.stylePrompt) });
    json() ? out(p) : console.log(`${p.system}\n\n${p.user}`);
  }));

program.command('ls').alias('list').description('list projects').action(act(async () => {
  const ps = await call('projects');
  if (json()) return out(ps);
  if (!ps.length) return console.log('No projects yet. Try: hqdesign new demo --style clarity --brief "A waitlist page for a cold brew subscription"');
  table([['NAME', 'STYLE', 'KIND', 'VERSIONS', 'SCORE', 'UPDATED'], ...ps.map((p: any) => [p.name, p.style, p.kind, String(p.versions.length), p.versions.at(-1)?.score?.toString() ?? '-', p.updatedAt.slice(0, 16).replace('T', ' ')])]);
}));

aiOpts(program.command('new <name>').description('start a project from a style and a brief')
  .requiredOption('-s, --style <id>', 'style from "hqdesign styles"').requiredOption('-b, --brief <text|@file|->', 'what the page is for')
  .option('-k, --kind <kind>', 'page kind from "hqdesign kinds"').option('--style-prompt <text|@file>', 'reword the style for this project only')
  .option('-g, --generate', 'design it right away (generate, measure, fix)').option('-r, --rounds <n>', 'fix rounds with --generate', '2'))
  .action(act(async (name, o) => {
    const p = await call('project_create', { name, style: o.style, kind: o.kind, brief: text(o.brief), stylePrompt: text(o.stylePrompt) });
    if (!o.generate) { showProject(p); if (!json()) console.log(`  next: hqdesign auto ${name}     (a model designs it)\n    or: hqdesign prompt -s ${p.style} -k ${p.kind} -b "..." , write the page, then hqdesign write ${name} page.html`); return; }
    const r = await call('auto', { name, rounds: Number(o.rounds), provider: o.provider, model: o.model }, { onProgress: progress });
    json() ? out(r) : (showProject(r.project), showLint(r.lint), (r.notes || []).forEach((n: string) => console.error(`  note: ${n}`)));
  }));

program.command('show <name>').description('show a project').action(act(async (name) => {
  const p = await call('project_get', { name });
  if (json()) return out(p);
  showProject(p);
  console.log(`  brief: ${p.brief}`);
  for (const v of p.versions) console.log(`  v${v.n}  ${v.at.slice(0, 16).replace('T', ' ')}  ${v.source}${v.provider ? ` ${v.provider}/${v.model}` : ''}  ${v.score !== undefined ? 'score ' + v.score : ''}  ${v.note || ''}`);
}));
program.command('set <name>').description('change a project\'s style, kind, brief or style wording').option('-s, --style <id>').option('-k, --kind <kind>').option('-b, --brief <text|@file|->').option('--style-prompt <text|@file>').option('--reset-style-prompt', 'go back to the library wording')
  .action(act(async (name, o) => showProject(await call('project_update', { name, style: o.style, kind: o.kind, brief: text(o.brief), stylePrompt: o.resetStylePrompt ? null : text(o.stylePrompt) }))));
program.command('rm <name>').description('delete a project').action(act(async (name) => { const r = await call('project_remove', { name }); json() ? out(r) : console.log(`removed ${name}`); }));

aiOpts(program.command('generate <name>').description('have a model design the page').option('-i, --instructions <text>'))
  .action(act(async (name, o) => showProject(await call('generate', { name, instructions: o.instructions, provider: o.provider, model: o.model }, { onProgress: progress }))));
aiOpts(program.command('revise <name> [instructions...]').description('change the page: your words plus what Chrome measured as wrong').option('--no-lint', 'do not measure first'))
  .action(act(async (name, words, o) => {
    const r = await call('revise', { name, instructions: words.join(' ') || undefined, useLint: o.lint, provider: o.provider, model: o.model }, { onProgress: progress });
    r.unchanged && !json() ? console.log(r.reason) : showProject(r);
  }));
aiOpts(program.command('auto <name>').description('generate, then measure and fix until it scores the target').option('-r, --rounds <n>', 'fix rounds', '2').option('-t, --target <score>', 'score to stop at', '92').option('-i, --instructions <text>'))
  .action(act(async (name, o) => {
    const r = await call('auto', { name, rounds: Number(o.rounds), target: Number(o.target), instructions: o.instructions, provider: o.provider, model: o.model }, { onProgress: progress });
    json() ? out(r) : (showProject(r.project), showLint(r.lint), (r.notes || []).forEach((n: string) => console.error(`  note: ${n}`)));
  }));
program.command('write <name> <file>').description('save an HTML file you wrote as the next version ("-" reads stdin)').option('-n, --note <text>')
  .action(act(async (name, file, o) => showProject(await call('write', { name, html: fs.readFileSync(file === '-' ? 0 : file, 'utf8'), note: o.note }))));
program.command('read <name>').description('print the current page\'s HTML').option('-v, --version <n>').action(act(async (name, o) => {
  const r = await call('read', { name, version: o.version ? Number(o.version) : undefined });
  json() ? out(r) : process.stdout.write(r.html);
}));
program.command('restore <name> <version>').description('make an older version current again').action(act(async (name, v) => showProject(await call('restore', { name, version: Number(v) }))));
program.command('lint <name>').description('measure the page in headless Chrome at 375px and 1280px').action(act(async (name) => {
  const r = await call('lint', { name });
  showLint(r);
  if (r.errors) process.exitCode = 2;
}));
program.command('shoot <name>').description('screenshot the page').option('-w, --width <px>', 'viewport width', '1280').option('--fold', 'only the first screen').option('-o, --out <file>', 'also copy the PNG here')
  .action(act(async (name, o) => {
    const r = await call('shoot', { name, width: Number(o.width), fullPage: !o.fold });
    if (o.out) fs.copyFileSync(r.path, o.out);
    json() ? out({ ...r, base64: undefined, out: o.out }) : console.log(o.out || r.path);
  }));
program.command('export <name> [dir]').description('copy the finished page and its stylesheets to a folder you can deploy').action(act(async (name, dir) => {
  const r = await call('export', { name, to: dir });
  json() ? out(r) : console.log(`exported to ${r.dir}`);
}));

program.command('serve').description('run the web app, HTTP API and MCP endpoint').option('-p, --port <port>', 'port', '4747').option('--host <host>', 'address to bind', '127.0.0.1').action(act(async (o) => {
  const { startServer } = await import('./server.ts');
  const s = await startServer({ port: Number(o.port), host: o.host });
  console.log(`hqdesign ${VERSION}\n  web app  ${s.url}/#key=${s.key}\n  API      ${s.url}/api/v1   (Authorization: Bearer ${s.key})\n  MCP      ${s.url}/mcp`);
  if (o.host !== '127.0.0.1' && o.host !== 'localhost') console.log('  listening beyond this machine: anyone with the key can design and delete projects');
}));
program.command('mcp').description('run the MCP server on stdio (for Claude Code, Cursor and other agents)').action(act(async () => { const { runStdioMcp } = await import('./mcp.ts'); await runStdioMcp(); }));
program.command('tui').description('open the terminal dashboard').action(act(async () => { const { runTui } = await import('./tui.ts'); await runTui(); }));

if (process.argv.length <= 2) {
  if (process.stdout.isTTY) process.argv.push('tui'); else process.argv.push('--help');
}
program.parseAsync();
