// hqdesign web app: pick a style prompt, change its words, brief it, review the page. No build step.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

const state = { key: '', meta: null, styles: [], kinds: [], projects: [], cat: 'All', style: null, project: null, lint: {}, busy: false };

// ---------------------------------------------------------------- API
const m = location.hash.match(/key=([^&]+)/);
if (m) { localStorage.setItem('hqdesign.key', decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname); }
state.key = localStorage.getItem('hqdesign.key') || '';

async function api(path, opts = {}) {
  const r = await fetch('api/v1' + path, { ...opts, headers: { authorization: 'Bearer ' + state.key, ...(opts.body ? { 'content-type': 'application/json' } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401) { askKey(); throw new Error('not connected'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `request failed (${r.status})`);
  return data;
}
/** Run an op. Slow ones come back as a job: poll it and show its progress. */
async function rpc(op, args = {}) {
  const r = await api('/rpc', { method: 'POST', body: { op, args } });
  if (!r.job) return r.result;
  for (;;) {
    await new Promise((s) => setTimeout(s, 1500));
    const j = await api('/jobs/' + r.job.id);
    if (j.state === 'done') return j.result;
    if (j.state === 'failed') throw new Error(j.error);
    status(`${op} ${args.name || ''}: ${j.progress}`, true);
  }
}

function status(text, busy = false) { $('status').textContent = text; $('status').toggleAttribute('data-busy', busy); }
function toast(text, tone) {
  const t = el('div', { className: 'alert', textContent: text }); if (tone) t.dataset.tone = tone;
  t.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  $('toasts').append(t); setTimeout(() => t.remove(), tone === 'danger' ? 9000 : 4000);
}
async function run(label, fn) {
  if (state.busy) return toast('Still working on the last request.', 'warning');
  state.busy = true; status(label, true);
  for (const b of document.querySelectorAll('main button')) b.disabled = true;
  try { await fn(); status('ready'); } catch (e) { status('ready'); toast(e.message, 'danger'); }
  state.busy = false;
  for (const b of document.querySelectorAll('main button')) b.disabled = false;
}
function askKey() {
  const d = $('keyDialog'); if (d.open) return;
  d.showModal();
  d.addEventListener('close', () => { localStorage.setItem('hqdesign.key', $('keyInput').value.trim()); location.reload(); }, { once: true });
}

// ---------------------------------------------------------------- styles
function renderCats() {
  const cats = ['All', ...new Set(state.styles.map((s) => s.category))];
  $('cats').replaceChildren(...cats.map((c) => {
    const b = el('button', { type: 'button', textContent: c }); b.dataset.variant = 'ghost';
    b.setAttribute('aria-pressed', String(c === state.cat));
    b.onclick = () => { state.cat = c; renderCats(); renderStyles(); };
    return b;
  }));
}
function renderStyles() {
  const list = state.styles.filter((s) => state.cat === 'All' || s.category === state.cat);
  $('styles').replaceChildren(...list.map((s) => {
    const b = el('button', { type: 'button' }, el('strong', { textContent: s.name + (s.custom ? ' *' : '') }), el('small', { textContent: s.summary }));
    b.setAttribute('aria-pressed', String(state.style?.id === s.id));
    b.onclick = () => pickStyle(s.id);
    return el('li', {}, b);
  }));
}
async function pickStyle(id, keepPrompt = false) {
  state.style = await api('/styles/' + id);
  if (!keepPrompt) $('prompt').value = state.style.prompt;
  $('removeStyle').hidden = !state.style.custom;
  $('removeStyle').textContent = state.style.base === state.style.id ? 'Restore the built-in' : 'Delete my style';
  const k = $('kind');
  if (state.style.bestFor.includes(k.value) === false && state.style.bestFor[0]) k.value = state.style.bestFor[0];
  promptNote(); renderStyles();
}
const reworded = () => state.style && $('prompt').value.trim() !== state.style.prompt.trim();
function promptNote() { $('promptNote').textContent = reworded() ? 'changed: used for this project only, unless you save it' : 'edit it to change the direction'; }

// ---------------------------------------------------------------- projects
function renderProjects() {
  const sel = $('project');
  sel.replaceChildren(...(state.projects.length ? state.projects.map((p) => el('option', { value: p.name, textContent: `${p.name} (${p.style})` })) : [el('option', { value: '', textContent: 'no projects yet' })]));
  if (state.project) sel.value = state.project.name;
}
async function loadProjects(select) {
  state.projects = await api('/projects');
  const want = select || state.project?.name || state.projects[0]?.name;
  state.project = state.projects.find((p) => p.name === want) || null;
  renderProjects(); renderProject();
}
function renderProject() {
  const p = state.project, has = !!p?.versions.length;
  $('preview').hidden = !has; $('empty').hidden = has; $('open').hidden = !has;
  $('where').firstElementChild.textContent = p ? `${p.dir}/index.html` : '';
  if (has) {
    const url = `${state.meta.preview}${p.name}/?v=${p.current}`;
    $('preview').src = url; $('open').href = url;
  } else { $('preview').removeAttribute('src'); $('empty').textContent = p ? `"${p.name}" has no page yet. Press Design it.` : 'No page yet. Pick a style, write a brief and press Design it.'; }
  $('versions').replaceChildren(...(p?.versions || []).slice().reverse().map((v) => {
    const li = el('li', {}, el('strong', { textContent: 'v' + v.n }), el('span', { textContent: `${v.at.slice(0, 16).replace('T', ' ')}  ${v.source}${v.model ? ' ' + v.model : ''}${v.score !== undefined ? '  score ' + v.score : ''}  ${v.note || ''}` }));
    if (v.n !== p.current) { const b = el('button', { type: 'button', textContent: 'Restore' }); b.dataset.variant = 'ghost'; b.onclick = () => run(`restoring v${v.n}`, async () => { await rpc('restore', { name: p.name, version: v.n }); await loadProjects(p.name); }); li.append(b); }
    return li;
  }));
  renderLint();
}
function renderLint() {
  const l = state.project && state.lint[state.project.name];
  if (!l || l.version !== state.project.current) return $('lintOut').replaceChildren();
  const head = el('div', { className: 'cluster' }, el('span', { className: 'score', textContent: `${l.score}/100` }), el('span', { textContent: `${l.errors} errors, ${l.warnings} warnings, ${l.notes} notes, measured in Chrome at 375px and 1280px` }));
  $('lintOut').replaceChildren(head, ...l.findings.map((f) => {
    const b = el('span', { className: 'badge', textContent: f.level === 'warn' ? 'warning' : f.level === 'info' ? 'note' : 'error' });
    if (f.level !== 'info') b.dataset.tone = f.level === 'error' ? 'danger' : 'warning';
    return el('div', { className: 'finding' }, b, el('span', { textContent: `${f.message} (${f.width}px)` }));
  }));
}
function setWidth(w) {
  const f = $('preview');
  if (w) { f.style.width = w + 'px'; f.dataset.width = w; } else { f.style.width = '100%'; delete f.dataset.width; }
}

// ---------------------------------------------------------------- actions
$('prompt').oninput = promptNote;
$('resetPrompt').onclick = () => { if (state.style) { $('prompt').value = state.style.prompt; promptNote(); } };
/** Show a project's own settings on the left: its style, its wording of the prompt, kind and brief. */
async function adopt(p) {
  if (!p) return;
  $('name').value = p.name; $('brief').value = p.brief;
  if (state.styles.some((s) => s.id === p.style)) { state.cat = 'All'; renderCats(); await pickStyle(p.style); }
  $('kind').value = p.kind;
  if (p.stylePrompt) { $('prompt').value = p.stylePrompt; promptNote(); }
}
$('project').onchange = () => { state.project = state.projects.find((p) => p.name === $('project').value) || null; renderProject(); adopt(state.project).catch((e) => toast(e.message, 'danger')); };
for (const r of document.querySelectorAll('input[name=w]')) r.onchange = () => setWidth(Number(r.value));

$('saveStyle').onclick = () => {
  if (!state.style) return;
  const d = $('saveDialog');
  $('styleId').value = state.style.custom ? state.style.id : state.style.id + '-mine';
  $('styleName').value = state.style.custom ? state.style.name : state.style.name + ' (mine)';
  d.returnValue = ''; d.showModal();
  d.addEventListener('close', () => {
    if (d.returnValue !== 'save') return;
    run('saving style', async () => {
      const id = $('styleId').value.trim();
      await api('/styles/' + id, { method: 'PUT', body: { from: state.style.id, name: $('styleName').value.trim() || undefined, prompt: $('prompt').value } });
      state.styles = await api('/styles'); renderCats(); await pickStyle(id); toast(`Saved style "${id}".`, 'success');
    });
  }, { once: true });
};
$('removeStyle').onclick = () => run('removing style', async () => {
  const id = state.style.id;
  const r = await api('/styles/' + id, { method: 'DELETE' });
  state.styles = await api('/styles'); renderCats();
  await pickStyle(r.restored ? id : state.styles[0].id);
  toast(r.restored ? `"${id}" is back to the built-in.` : `Deleted "${id}".`);
});
$('copyPrompt').onclick = () => run('composing prompt', async () => {
  if (!$('brief').value.trim()) throw new Error('Write a brief first.');
  const p = await api('/prompt', { method: 'POST', body: { style: state.style.id, kind: $('kind').value, brief: $('brief').value, stylePrompt: reworded() ? $('prompt').value : undefined } });
  await navigator.clipboard.writeText(`${p.system}\n\n${p.user}`);
  toast('Full prompt copied. Paste it into any coding agent, then save its HTML with the write tool.', 'success');
});
$('design').onclick = () => run('designing', async () => {
  const name = $('name').value.trim(), brief = $('brief').value.trim();
  if (!state.style) throw new Error('Pick a style first.');
  if (!name || !brief) throw new Error('Give the project a name and a brief.');
  const body = { style: state.style.id, kind: $('kind').value, brief, stylePrompt: reworded() ? $('prompt').value : null };
  if (state.projects.some((p) => p.name === name)) await api('/projects/' + name, { method: 'PATCH', body });
  else await api('/projects', { method: 'POST', body: { ...body, name, stylePrompt: body.stylePrompt || undefined } });
  await loadProjects(name);
  const r = await rpc('auto', { name });
  state.lint[name] = r.lint;
  await loadProjects(name);
  toast(`${name}: score ${r.lint.score}/100 after ${r.history.length} version${r.history.length === 1 ? '' : 's'}.`, 'success');
});
$('revise').onclick = () => run('revising', async () => {
  const p = state.project; if (!p?.versions.length) throw new Error('There is no page to revise yet.');
  const r = await rpc('revise', { name: p.name, instructions: $('instructions').value.trim() || undefined });
  if (r.unchanged) return toast('Nothing measured as wrong. Say what to change.');
  $('instructions').value = '';
  state.lint[p.name] = await rpc('lint', { name: p.name });
  await loadProjects(p.name);
});
$('lint').onclick = () => run('measuring', async () => {
  const p = state.project; if (!p?.versions.length) throw new Error('There is no page to measure yet.');
  state.lint[p.name] = await rpc('lint', { name: p.name });
  await loadProjects(p.name);
});
$('remove').onclick = () => {
  const p = state.project; if (!p) return;
  if (!confirm(`Delete "${p.name}" and all its versions?`)) return;
  run('deleting', async () => { await api('/projects/' + p.name, { method: 'DELETE' }); state.project = null; await loadProjects(); });
};

// ---------------------------------------------------------------- start
(async () => {
  if (!state.key) return askKey();
  try {
    [state.meta, state.styles, state.kinds] = await Promise.all([api('/meta'), api('/styles'), api('/kinds')]);
    $('version').textContent = 'v' + state.meta.version;
    $('kind').replaceChildren(...state.kinds.map((k) => el('option', { value: k.id, textContent: k.name })));
    renderCats();
    await pickStyle(state.styles[0].id);
    await loadProjects();
    await adopt(state.project);
    const ai = state.meta.providers;
    status(ai.c0mpute || ai.openai || ai.anthropic ? 'ready' : 'ready (no model key set: C0MPUTE_API_KEY gives full access; without one c0mpute allows a few free runs a day)');
  } catch (e) { if (e.message !== 'not connected') status('could not reach hqdesign: ' + e.message); }
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
