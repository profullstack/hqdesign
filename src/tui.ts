// Terminal dashboard on @profullstack/hqtui: the style library with its prompts on one side, projects
// and their measured problems on the other. Every action goes through the same op table as the CLI.
import { createApp, editText, insertText } from '@profullstack/hqtui';
import type { KeyEvent, TextEditState } from '@profullstack/hqtui';
import { call } from './ops.ts';

type Field = TextEditState;
type Modal =
  | { kind: 'new'; style: string; name: Field; brief: Field; focus: 0 | 1; error: string }
  | { kind: 'revise'; project: string; text: Field }
  | { kind: 'confirm'; project: string };

export interface TuiState {
  styles: any[]; projects: any[]; focus: 'styles' | 'projects'; style: number; project: number;
  prompt: string; lint: Record<string, any>; status: string; busy: string; modal: Modal | null;
}
export interface Handlers { selectStyle(i: number): void; selectProject(i: number): void }

const field = (value = ''): Field => ({ value, cursor: value.length });
const KEYS = 'tab switch  ↑↓ move  n new  a auto-design  l lint  r revise  s screenshot  e export  d delete  q quit';

export function emptyState(): TuiState {
  return { styles: [], projects: [], focus: 'styles', style: 0, project: 0, prompt: '', lint: {}, status: 'ready', busy: '', modal: null };
}

export function view(ui: any, theme: any, state: TuiState, h: Handlers) {
  const t = theme;
  const st = state.styles[state.style], pr = state.projects[state.project];
  ui.panel({ title: ' hqdesign ', subtitle: state.busy ? ` ${state.busy} ` : undefined, size: 3 }, (p: any) => {
    p.text(state.status, { fg: state.busy ? t.accent : t.muted, wrap: false });
  });
  ui.row({ size: 'fill' }, (row: any) => {
    row.column({ size: '46%' }, (left: any) => {
      left.panel({ title: ' Styles ', subtitle: ` ${state.styles.length} `, size: '55%', color: state.focus === 'styles' ? t.accent : undefined }, (p: any) => {
        p.table({
          rows: state.styles.map((s) => ({ id: s.id + (s.custom ? '*' : ''), category: s.category, look: s.look || 'house' })),
          selected: state.style, followSelection: true, scrollbar: true, size: 'fill',
          columns: [{ key: 'id', title: 'STYLE' }, { key: 'category', title: 'CATEGORY', width: 16 }, { key: 'look', title: 'LOOK', width: 11 }],
          onSelectRow: (r: number) => h.selectStyle(r),
        });
      });
      left.panel({ title: ' Projects ', subtitle: ` ${state.projects.length} `, size: 'fill', color: state.focus === 'projects' ? t.accent : undefined }, (p: any) => {
        if (!state.projects.length) { p.text('No projects yet. Pick a style and press n.', { fg: t.muted }); return; }
        p.table({
          rows: state.projects.map((x) => ({ name: x.name, style: x.style, v: String(x.versions.length), score: x.versions.at(-1)?.score?.toString() ?? '-' })),
          selected: state.project, followSelection: true, scrollbar: true, size: 'fill',
          columns: [{ key: 'name', title: 'PROJECT' }, { key: 'style', title: 'STYLE', width: 12 }, { key: 'v', title: 'VER', width: 3, align: 'right' }, { key: 'score', title: 'SCORE', width: 5, align: 'right' }],
          onSelectRow: (r: number) => h.selectProject(r),
        });
      });
    });
    row.column({ size: 'fill' }, (right: any) => {
      if (state.focus === 'styles' || !pr) {
        right.panel({ title: st ? ` ${st.name} ` : ' Style ', subtitle: st ? ` best for ${st.bestFor.join(', ')} ` : undefined, size: 'fill' }, (p: any) => {
          if (!st) return;
          p.text(st.summary, { fg: t.accent });
          p.text('');
          p.text(state.prompt || '...', {});
        });
      } else {
        const l = state.lint[pr.name];
        right.panel({ title: ` ${pr.name} `, subtitle: ` ${pr.style} / ${pr.kind} `, size: 'fill' }, (p: any) => {
          p.text(pr.brief, {});
          p.text('');
          p.text(pr.dir + '/index.html', { fg: t.muted, wrap: false });
          p.text('');
          if (!pr.versions.length) p.text('No page yet. Press a to design it.', { fg: t.muted });
          else if (!l) p.text('Press l to measure this page in Chrome.', { fg: t.muted });
          else {
            p.text(`score ${l.score}/100   ${l.errors} errors  ${l.warnings} warnings  ${l.notes} notes`, { fg: l.errors ? t.danger : t.accent, bold: true });
            for (const f of l.findings) p.text(`${f.level === 'error' ? 'x' : f.level === 'warn' ? '!' : '-'} [${f.width}] ${f.message}`, { fg: f.level === 'error' ? t.danger : f.level === 'warn' ? t.warning ?? t.accent : t.muted });
          }
        });
      }
    });
  });
  ui.row({ size: 1, padding: [0, 1] }, (row: any) => row.text(KEYS, { fg: t.muted, wrap: false, size: 'fill' }));

  const m = state.modal;
  if (!m) return;
  if (m.kind === 'new') {
    ui.modal({ title: ` New project in ${m.style} `, width: 76, height: 11 }, (b: any) => {
      b.textInput({ label: 'Name  ', value: m.name.value, cursor: m.name.cursor, focused: m.focus === 0, placeholder: 'coffee-waitlist' });
      b.textInput({ label: 'Brief ', value: m.brief.value, cursor: m.brief.cursor, focused: m.focus === 1, placeholder: 'what the page is for, who reads it, what they should do' });
      b.text(m.error || 'tab switches field · enter creates and designs it · esc cancels', { fg: m.error ? t.danger : t.muted });
    });
  } else if (m.kind === 'revise') {
    ui.modal({ title: ` Revise ${m.project} `, width: 76, height: 8 }, (b: any) => {
      b.textInput({ label: 'Change ', value: m.text.value, cursor: m.text.cursor, focused: true, placeholder: 'leave empty to fix only what Chrome measured' });
      b.text('enter revises · esc cancels', { fg: t.muted });
    });
  } else {
    ui.modal({ title: ' Delete project ', width: 60, height: 7, color: t.danger }, (b: any) => {
      b.text(`Delete "${m.project}" and all its versions?`, {});
      b.text('y deletes · any other key cancels', { fg: t.muted });
    });
  }
}

export async function runTui() {
  const app = await createApp({ quitKeys: [], focusNavigation: false });
  const state = emptyState();
  const changed = () => app.invalidate();
  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  async function loadPrompt() {
    const s = state.styles[state.style];
    if (!s) return;
    try { state.prompt = (await call('style_get', { id: s.id })).prompt; } catch (e) { state.prompt = msg(e); }
    changed();
  }
  async function refresh() {
    state.styles = await call('styles');
    state.projects = await call('projects');
    state.style = Math.min(state.style, Math.max(0, state.styles.length - 1));
    state.project = Math.min(state.project, Math.max(0, state.projects.length - 1));
    await loadPrompt();
  }
  async function job(label: string, fn: () => Promise<string | void>) {
    if (state.busy) { state.status = `still ${state.busy}; wait for it to finish`; return changed(); }
    state.busy = label; state.status = label; changed();
    try { state.status = (await fn()) || 'done'; } catch (e) { state.status = 'failed: ' + msg(e); }
    state.busy = '';
    try { state.projects = await call('projects'); } catch { /* keep the old list */ }
    changed();
  }
  const onProgress = (p: { stage: string; detail?: string }) => { state.status = `${state.busy}: ${p.stage}${p.detail ? ' ' + p.detail : ''}`; changed(); };
  const current = () => state.projects[state.project];
  const handlers: Handlers = {
    selectStyle: (i) => { state.focus = 'styles'; state.style = i; void loadPrompt(); changed(); },
    selectProject: (i) => { state.focus = 'projects'; state.project = i; changed(); },
  };
  const move = (d: number) => {
    if (state.focus === 'styles') handlers.selectStyle(Math.max(0, Math.min(state.styles.length - 1, state.style + d)));
    else handlers.selectProject(Math.max(0, Math.min(state.projects.length - 1, state.project + d)));
  };

  function modalKey(e: KeyEvent) {
    const m = state.modal!;
    if (e.name === 'escape') { state.modal = null; return changed(); }
    if (m.kind === 'confirm') {
      state.modal = null;
      if (e.char === 'y') void job(`deleting ${m.project}`, async () => { await call('project_remove', { name: m.project }); return `deleted ${m.project}`; });
      return changed();
    }
    if (m.kind === 'revise') {
      if (e.name === 'enter') {
        state.modal = null;
        void job(`revising ${m.project}`, async () => { const r = await call('revise', { name: m.project, instructions: m.text.value || undefined }, { onProgress }); return r.unchanged ? r.reason : `${m.project} is now v${r.current}; press l to measure it`; });
      } else { const n = editText(m.text, e); if (n) m.text = n; }
      return changed();
    }
    if (e.name === 'tab') { m.focus = m.focus === 0 ? 1 : 0; return changed(); }
    if (e.name === 'enter') {
      const name = m.name.value.trim(), brief = m.brief.value.trim();
      if (!name || !brief) { m.error = 'both a name and a brief are needed'; return changed(); }
      state.modal = null;
      void job(`designing ${name}`, async () => {
        await call('project_create', { name, style: m.style, brief });
        const r = await call('auto', { name }, { onProgress });
        state.lint[name] = r.lint; state.focus = 'projects'; state.project = 0;
        return `${name}: score ${r.lint.score}/100 at ${r.project.dir}/index.html`;
      });
      return changed();
    }
    const cur = m.focus === 0 ? m.name : m.brief;
    const n = editText(cur, e);
    if (n) { if (m.focus === 0) m.name = n; else m.brief = n; m.error = ''; }
    changed();
  }

  app.on('paste', (e: any) => {
    const m = state.modal;
    if (!m) return;
    if (m.kind === 'new') { if (m.focus === 0) m.name = insertText(m.name, e.text.trim()); else m.brief = insertText(m.brief, e.text.replace(/\s+/g, ' ')); }
    else if (m.kind === 'revise') m.text = insertText(m.text, e.text.replace(/\s+/g, ' '));
    changed();
  });
  app.on('key', (e: KeyEvent) => {
    if (e.key === 'ctrl+c') return app.quit();
    if (state.modal) return modalKey(e);
    const k = e.char || e.name, p = current();
    if (k === 'q') return app.quit();
    if (e.name === 'tab') { state.focus = state.focus === 'styles' ? 'projects' : 'styles'; return changed(); }
    if (e.name === 'up' || k === 'k') return move(-1);
    if (e.name === 'down' || k === 'j') return move(1);
    if (k === 'n') { const s = state.styles[state.style]; if (s) state.modal = { kind: 'new', style: s.id, name: field(), brief: field(), focus: 0, error: '' }; return changed(); }
    if (!p) return;
    if (k === 'a') void job(`designing ${p.name}`, async () => { const r = await call('auto', { name: p.name }, { onProgress }); state.lint[p.name] = r.lint; return `${p.name}: score ${r.lint.score}/100`; });
    else if (k === 'l') void job(`measuring ${p.name}`, async () => { const r = await call('lint', { name: p.name }); state.lint[p.name] = r; state.focus = 'projects'; return `${p.name}: score ${r.score}/100`; });
    else if (k === 'r') { state.modal = { kind: 'revise', project: p.name, text: field() }; changed(); }
    else if (k === 's') void job(`screenshot of ${p.name}`, async () => `saved ${(await call('shoot', { name: p.name })).path}`);
    else if (k === 'e') void job(`exporting ${p.name}`, async () => `exported to ${(await call('export', { name: p.name })).dir}`);
    else if (k === 'd') { state.modal = { kind: 'confirm', project: p.name }; changed(); }
  });
  app.render(({ ui, theme }: any) => view(ui, theme, state, handlers));
  await refresh();
  await app.start();
}
