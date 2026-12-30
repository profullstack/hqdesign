// Builds the static site for https://hqdesign.pwa.pit.world into apps/site/dist:
//   /                 landing page and the style gallery (footer and webring row baked in)
//   /samples/<id>/    one real page per style, as hqdesign exported it
//   /styles.json      the whole prompt library, machine readable
//   /llms.txt         what an agent needs to use it
// Run `pnpm build` first: the style library is read from dist/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { footerHtml, descriptor } from '@profullstack/footer';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dist = path.join(here, 'dist');
const SITE = 'https://hqdesign.pwa.pit.world/';
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const { BUILTIN } = await import(path.join(root, 'dist/styles.js'));
const { KINDS } = await import(path.join(root, 'dist/prompt.js'));
const { ops } = await import(path.join(root, 'dist/ops.js'));
const nm = (p) => fs.realpathSync(path.join(root, 'node_modules', p));
const cp = (from, to) => fs.cpSync(from, to, { recursive: true, dereference: true });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'vendor/css'), { recursive: true });
fs.mkdirSync(path.join(dist, 'vendor/modern-css'), { recursive: true });
for (const f of fs.readdirSync(path.join(nm('@profullstack/css'), 'css'))) if (f.endsWith('.css')) fs.copyFileSync(path.join(nm('@profullstack/css'), 'css', f), path.join(dist, 'vendor/css', f));
for (const f of ['modern.css', 'functions.css']) fs.copyFileSync(path.join(nm('@profullstack/modern-css'), f), path.join(dist, 'vendor/modern-css', f));
cp(path.join(root, 'web/icons'), path.join(dist, 'icons'));
if (fs.existsSync(path.join(here, 'assets'))) cp(path.join(here, 'assets'), path.join(dist, 'assets'));

// Samples: apps/site/samples/<id>.html, exactly as `hqdesign export` wrote them. They link
// "vendor/..." relative to themselves; on the site they share one copy at /vendor/.
const samplesDir = path.join(here, 'samples');
const meta = fs.existsSync(path.join(samplesDir, 'samples.json')) ? JSON.parse(fs.readFileSync(path.join(samplesDir, 'samples.json'), 'utf8')) : {};
const hasSample = (id) => fs.existsSync(path.join(samplesDir, `${id}.html`));
for (const s of BUILTIN) {
  if (!hasSample(s.id)) continue;
  fs.mkdirSync(path.join(dist, 'samples', s.id), { recursive: true });
  const html = fs.readFileSync(path.join(samplesDir, `${s.id}.html`), 'utf8').replace(/(href|src)="vendor\//g, '$1="/vendor/');
  fs.writeFileSync(path.join(dist, 'samples', s.id, 'index.html'), html);
}

const links = [
  { label: 'Styles', href: '/#styles' },
  { label: 'GitHub', href: 'https://github.com/profullstack/hqdesign' },
  { label: 'npm', href: 'https://www.npmjs.com/package/@profullstack/hqdesign' },
  { label: 'Profullstack CSS', href: 'https://profullstack.com/css/docs/' },
  { label: 'c0mpute', href: 'https://c0mpute.com' },
];
// Baked for the ring verifier and for readers without script; embed.js then swaps in the @latest footer in the
// browser, so a footer release reaches this static page with no rebuild.
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const siteFooter = `<div data-profullstack-footer data-site="${SITE}" data-since="2026" data-links="${attr(JSON.stringify(links))}">
${await footerHtml({ site: SITE, links, since: 2026 })}
</div>
<script type="module" src="https://cdn.jsdelivr.net/npm/@profullstack/footer@latest/src/embed.js"></script>`;
// pit.world hosts get the pit.world network footer last (site footer, webring row, pit footer).
let pitFooter = '';
try {
  const r = await fetch('https://pit.world/snippets/footer.html?site=hqdesign.pwa.pit.world', { signal: AbortSignal.timeout(8000) });
  if (r.ok) pitFooter = await r.text();
} catch { /* built offline: the site footer and ring row still render */ }
if (!pitFooter) console.warn('warning: pit.world footer snippet not fetched; rebuild when pit.world is reachable');

fs.mkdirSync(path.join(dist, '.well-known'), { recursive: true });
fs.writeFileSync(path.join(dist, '.well-known/openwebring.json'), JSON.stringify(descriptor({ site: SITE, name: 'hqdesign' }), null, 2));
fs.writeFileSync(path.join(dist, 'styles.json'), JSON.stringify({ version: pkg.version, kinds: KINDS, styles: BUILTIN.map((s) => ({ ...s, sample: hasSample(s.id) ? `${SITE}samples/${s.id}/` : null })) }, null, 2));

const code = (s) => `<pre><code>${esc(s)}</code></pre>`;
const desc = 'hqdesign designs web pages in code. Pick one of 18 style prompts or rewrite it, give it a brief, and a model writes the page on real CSS while headless Chrome measures it and sends back what to fix. CLI, terminal dashboard, MCP server, HTTP API and web app.';
const cats = [...new Set(BUILTIN.map((s) => s.category))];
const sampleCount = BUILTIN.filter((s) => hasSample(s.id)).length;

const card = (s) => {
  const m = meta[s.id] || {};
  const sample = hasSample(s.id);
  return `<li class="card subgrid-card style" id="style-${s.id}">
  ${sample ? `<a class="thumb-frame" href="/samples/${s.id}/" aria-label="Open the ${esc(s.name)} sample page"><iframe src="/samples/${s.id}/" loading="lazy" tabindex="-1" aria-hidden="true" title="" sandbox></iframe></a>` : `<div class="thumb-frame empty"><span>${esc(s.look || 'house theme')}</span></div>`}
  <div class="stack" data-space="sm">
    <h3>${esc(s.name)}</h3>
    <p>${esc(s.summary)}</p>
    <p class="cluster"><span class="badge">${esc(s.look ? 'look: ' + s.look : 'house theme')}</span>${s.bestFor.map((k) => `<span class="badge">${esc(k)}</span>`).join('')}${m.score !== undefined ? `<span class="badge" data-tone="success">sample scored ${m.score}/100</span>` : ''}</p>
  </div>
  <details class="accordion">
    <summary>Read the prompt</summary>
    <pre class="prompt" id="prompt-${s.id}">${esc(s.prompt)}</pre>
    <p class="cluster"><button type="button" data-variant="secondary" data-copy="prompt-${s.id}">Copy prompt</button>${sample ? `<a href="/samples/${s.id}/">Open the sample</a>` : ''}</p>
  </details>
  <code class="use">hqdesign new mysite --style ${s.id} --brief "..."</code>
</li>`;
};

const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>hqdesign: design web pages in code from style prompts you can pick or rewrite</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}">
<meta property="og:title" content="hqdesign: pick a style prompt, write a brief, ship the page">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}">
<meta property="og:type" content="website">
${fs.existsSync(path.join(here, 'assets/og.png')) ? `<meta property="og:image" content="${SITE}assets/og.png">` : ''}
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/vendor/css/profullstack.css">
<link rel="stylesheet" href="/vendor/modern-css/modern.css">
<style>
  .hero { padding-block: var(--pf-space-8) var(--pf-space-6); }
  .hero h1 { font-size: 2.2rem; font-size: --fluid(2.1rem, 3.5rem); line-height: 1.06; max-width: 18ch; }
  .lede { font-size: 1.2rem; max-width: 60ch; color: var(--pf-color-ink-muted); }
  pre { overflow-x: auto; }
  .copyline { display: flex; gap: var(--pf-space-2); align-items: stretch; flex-wrap: wrap; }
  .copyline code { flex: 1 1 20rem; padding: .7rem .9rem; border: 1px solid var(--pf-color-border); border-radius: var(--pf-radius-md); overflow-x: auto; white-space: nowrap; }
  .styles { list-style: none; padding: 0; margin: 0; --card-rows: 4; --card-min: 19rem; --card-gap: var(--pf-space-3); }
  .style h3 { font-size: 1.15rem; }
  .thumb-frame { display: block; aspect-ratio: 16 / 10; overflow: hidden; border-radius: var(--pf-radius-sm); border: 1px solid var(--pf-color-border); position: relative; container-type: inline-size; background: var(--pf-color-surface-raised); }
  .thumb-frame iframe { position: absolute; inset: 0 auto auto 0; width: 1280px; height: 800px; border: 0; transform-origin: 0 0; transform: scale(calc(100cqw / 1280px)); pointer-events: none; }
  .thumb-frame.empty { display: grid; place-items: center; color: var(--pf-color-ink-muted); font-family: var(--pf-font-mono); }
  .prompt { white-space: pre-wrap; font-size: .8125rem; line-height: 1.55; }
  .use { display: block; font-size: .8125rem; overflow-x: auto; white-space: nowrap; padding: .5rem .65rem; }
  .cat { margin-block: var(--pf-space-6) var(--pf-space-3); }
  .num { font-family: var(--pf-font-mono); font-size: 2rem; line-height: 1; }
  table code { white-space: nowrap; }
  .how { list-style: none; padding: 0; counter-reset: how; } .how li { counter-increment: how; } .how li::before { content: "0" counter(how); display: block; font-family: var(--pf-font-mono); color: var(--pf-color-ink-muted); margin-bottom: var(--pf-space-2); }
</style>
</head>
<body>
<header class="container">
  <nav class="cluster" data-justify="between" aria-label="Main" style="padding-block: var(--pf-space-4)">
    <a href="/" class="cluster" style="text-decoration: none"><img src="/icons/icon.svg" alt="" width="28" height="28"><strong>hqdesign</strong></a>
    <span class="cluster"><a href="#styles">Styles</a><a href="#how">How it works</a><a href="#agents">For agents</a><a href="https://github.com/profullstack/hqdesign">GitHub</a></span>
  </nav>
</header>
<main class="container">
  <section class="hero stack" data-space="lg">
    <p class="eyebrow">Design in code, not on a canvas</p>
    <h1>Pick a style prompt. Write a brief. Ship the page.</h1>
    <p class="lede">hqdesign keeps a library of ${BUILTIN.length} design directions written as prompts. Pick one or rewrite it, describe your page, and a model writes it on real CSS. Headless Chrome then measures the result at phone and desktop widths and the model fixes what was measured.</p>
    <div class="copyline"><code id="install">npm install -g @profullstack/hqdesign</code><button type="button" data-copy="install">Copy</button></div>
    <p class="cluster"><a class="button" href="#styles">Browse the ${BUILTIN.length} styles</a><a class="button" data-variant="ghost" href="https://github.com/profullstack/hqdesign">Read the source</a></p>
  </section>

  <section class="section" aria-label="In numbers" style="padding-block: var(--pf-space-6)">
    <div class="grid" data-columns="4" data-rules>
      <div class="stack" data-space="sm"><span class="num">${BUILTIN.length}</span><span>style prompts in ${cats.length} families</span></div>
      <div class="stack" data-space="sm"><span class="num">${KINDS.length}</span><span>page kinds, from waitlist to dashboard</span></div>
      <div class="stack" data-space="sm"><span class="num">20</span><span>checks measured in a real browser</span></div>
      <div class="stack" data-space="sm"><span class="num">5</span><span>ways in: CLI, TUI, MCP, API, web app</span></div>
    </div>
  </section>

  <section id="styles" class="stack">
    <h2>The style library</h2>
    <p class="lede">Every style is plain text you can read, copy and change. Each one rides a look from <a href="https://profullstack.com/css/docs/">@profullstack/css</a>, so colors and type come from the stylesheet and the prompt only decides layout, hierarchy and voice. ${sampleCount ? `The ${sampleCount} previews below are real pages made through hqdesign, each for a different made-up brief; open one to see it full size.` : ''}</p>
    ${cats.map((c) => `<h3 class="cat">${esc(c)}</h3>\n<ul class="styles subgrid-cards" role="list">\n${BUILTIN.filter((s) => s.category === c).map(card).join('\n')}\n</ul>`).join('\n')}
  </section>

  <section class="section stack">
    <h2>Make a style your own</h2>
    <p class="lede">Add one line for your audience, or rewrite the whole direction. Your version is saved beside the originals and works everywhere a built-in does.</p>
    ${code(`hqdesign style save clarity-fintech --from clarity \\
  --append "Audience: finance teams. Use exact figures and name the compliance standard."
hqdesign style edit editorial --as editorial-mine     # opens $EDITOR
hqdesign new pricing --style clarity-fintech --kind pricing --brief @brief.txt`)}
    <p>In the web app the prompt is a text box: change it for one project, or press <strong>Save as my style</strong>.</p>
  </section>

  <section id="how" class="section stack">
    <h2>How it works</h2>
    <ol class="grid how" data-columns="3">
      <li><strong>Brief.</strong> Name the page kind and say what it is for, who reads it and what they should do.</li>
      <li><strong>Design.</strong> A model writes one HTML file on the house stylesheets from the style prompt. c0mpute first; OpenAI or Anthropic if you set their keys.</li>
      <li><strong>Measure and fix.</strong> Chrome reports sideways scroll, contrast, small text, tap targets, labels, heading order, invented classes and undefined tokens. The model fixes them and the best version is kept.</li>
    </ol>
    ${code(`hqdesign new brew --style clarity --kind waitlist \\
  --brief "Cold brew subscription in Lisbon, 14 euros a week. Readers join the waitlist."
hqdesign auto brew          # write, measure, fix, keep the best version
hqdesign lint brew          # score and findings, measured at 375px and 1280px
hqdesign shoot brew -w 375  # screenshot
hqdesign export brew ./site # one HTML file and two stylesheets, ready to deploy`)}
  </section>

  <section id="agents" class="section stack">
    <h2>Your agent can be the designer</h2>
    <p class="lede">hqdesign is also an MCP server. The <code>prompt</code> tool returns the style direction and the stylesheet contract, your agent writes the HTML, and <code>lint</code> and <code>shoot</code> tell it what to fix. The samples on this page were made that way.</p>
    ${code(`claude mcp add hqdesign -- hqdesign mcp     # or: hqdesign serve, then POST /mcp`)}
    <div style="overflow-x: auto"><table>
      <thead><tr><th>Tool</th><th>What it does</th></tr></thead>
      <tbody>${Object.entries(ops).map(([n, o]) => `<tr><td><code>${n}</code></td><td>${esc(o.description)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="section stack">
    <h2>Five ways in, one set of operations</h2>
    <div class="grid" data-columns="3">
      <article class="card stack" data-space="sm"><h3>CLI</h3><p><code>hqdesign styles</code>, <code>new</code>, <code>auto</code>, <code>revise</code>, <code>lint</code>, <code>shoot</code>, <code>export</code>. Add <code>--json</code> to script it.</p></article>
      <article class="card stack" data-space="sm"><h3>Terminal dashboard</h3><p><code>hqdesign</code> with no arguments: styles and their prompts on one side, projects and measured problems on the other.</p></article>
      <article class="card stack" data-space="sm"><h3>Web app</h3><p><code>hqdesign serve</code>: pick a style, edit its prompt, preview at phone, tablet and full width, revise in place.</p></article>
      <article class="card stack" data-space="sm"><h3>MCP</h3><p><code>hqdesign mcp</code> on stdio, or <code>/mcp</code> on the server. Screenshots come back as images.</p></article>
      <article class="card stack" data-space="sm"><h3>HTTP API</h3><p><code>/api/v1</code> with a bearer key. Slow operations return a job you poll.</p></article>
      <article class="card stack" data-space="sm"><h3>Library</h3><p><code>import { compose, lint, getStyle } from '@profullstack/hqdesign'</code> in your own tools.</p></article>
    </div>
  </section>

  <section class="section stack">
    <h2>Questions</h2>
    <details class="accordion"><summary>What does it cost?</summary><p>hqdesign is free and MIT licensed. You pay only for the model calls you make. With no key at all, c0mpute allows a few free runs a day on small models.</p></details>
    <details class="accordion"><summary>Which model writes the page?</summary><p>Whatever <a href="https://www.npmjs.com/package/@profullstack/ai-providers">@profullstack/ai-providers</a> reaches: the c0mpute network first, then OpenAI or Anthropic when their keys are set. <code>--provider</code> and <code>--model</code> pick one. A stronger model designs a better page; the lint loop keeps any model honest about what it actually rendered.</p></details>
    <details class="accordion"><summary>What do I get at the end?</summary><p>A folder with <code>index.html</code> and the two stylesheets. It opens from disk, deploys anywhere static files do, and is ordinary HTML you can keep editing.</p></details>
    <details class="accordion"><summary>Does lint replace looking at it?</summary><p>No. Lint catches what can be measured. Taste still needs eyes, which is why <code>shoot</code> exists and why the MCP server returns the screenshot to your agent.</p></details>
  </section>
</main>
${siteFooter}
${pitFooter}
<script>
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent); const t = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = t; }, 1500); } catch {}
});
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(dist, 'index.html'), html);
fs.writeFileSync(path.join(dist, 'llms.txt'), `# hqdesign

> ${desc}

- Install: \`npm install -g @profullstack/hqdesign\` (Node 22+, Chrome or Chromium for lint and screenshots)
- Style library as JSON (ids, looks, full prompt text, sample URLs): ${SITE}styles.json
- MCP: \`hqdesign mcp\` (stdio) or \`hqdesign serve\` then POST /mcp with \`Authorization: Bearer <key>\`
- Agent as designer: call \`prompt\` (style + brief -> full design prompt), write the HTML, save it with \`write\`, then \`lint\` and \`shoot\` and fix what they show
- Model as designer: \`project_create\` then \`auto\` (generate, measure, fix; c0mpute first)
- API: \`hqdesign serve\`, then /api/v1 (GET /api/v1/ops lists every operation)
- Source and docs: https://github.com/profullstack/hqdesign

## Styles

${BUILTIN.map((s) => `- \`${s.id}\` (${s.category}): ${s.summary}`).join('\n')}

## Page kinds

${KINDS.map((k) => `- \`${k.id}\`: ${k.recipe}`).join('\n')}
`);
console.log(`site built: ${dist} (${sampleCount}/${BUILTIN.length} samples, ${pitFooter ? 'with' : 'WITHOUT'} pit footer)`);
