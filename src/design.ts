// The design loop: a model writes the page from the style prompt, Chrome measures it, the model fixes
// what was measured. AI goes through @profullstack/ai-providers: c0mpute first, OpenAI/Anthropic after.
import fs from 'node:fs';
import path from 'node:path';
import { streamText } from '@profullstack/ai-providers';
import { render, score } from './browser.ts';
import type { Finding } from './browser.ts';
import { compose, extractHtml, getKind } from './prompt.ts';
import * as projects from './projects.ts';
import { projectDir } from './paths.ts';

export interface Progress { stage: string; detail?: string }
export interface AiOpts { instructions?: string; provider?: string; model?: string; onProgress?: (p: Progress) => void }
export interface LintResult { name: string; version: number; score: number; errors: number; warnings: number; notes: number; findings: Finding[]; heights: Record<string, number> }

const brief = (f: Finding) => `[${f.width}px] ${f.message}`;

async function ask(prompt: { system: string; user: string }, o: AiOpts) {
  let chars = 0, last = 0;
  const models = o.model ? { c0mpute: o.model, openai: o.model, anthropic: o.model } : undefined;
  const run = async (messages: { role: 'system' | 'user' | 'assistant'; content: string }[], only?: string[]) => {
    const s = streamText({
      messages, maxTokens: 16000, temperature: 0.7, feature: 'hqdesign', models, only,
      timeoutMs: Number(process.env.HQDESIGN_TIMEOUT_MS) || 600_000,
      onStatus: (st) => { if (st.stage !== 'writing') o.onProgress?.({ stage: `c0mpute ${st.stage}`, detail: 'model' in st && st.model ? String(st.model) : 'reason' in st ? st.reason : undefined }); },
      onToken: (t) => { chars += t.length; if (chars - last > 2000) { last = chars; o.onProgress?.({ stage: 'writing', detail: `${Math.round(chars / 1000)}k characters` }); } },
    });
    for await (const _ of s.textStream) { /* drained through onToken */ }
    return s.result;
  };
  const base = [{ role: 'system' as const, content: prompt.system }, { role: 'user' as const, content: prompt.user }];
  const first = await run(base, o.provider ? [o.provider] : undefined);
  let text = first.text;
  // A small model often stops mid-page. Ask the same provider to carry on from the last characters.
  for (let i = 0; i < 2 && /<html[\s>]/i.test(text) && !/<\/html>/i.test(text); i++) {
    o.onProgress?.({ stage: 'continuing', detail: 'the answer was cut off' });
    const more = await run([...base, { role: 'assistant', content: text }, { role: 'user', content: `You stopped mid-page. Continue from exactly where you stopped and finish the document through </html>. Output only the remaining HTML, starting with the very next character after:\n${text.slice(-200)}` }], [String(first.provider)]);
    text += more.text.replace(/^\s*```(?:html)?\s*\n?/i, '').replace(/```\s*$/, '');
  }
  return { html: extractHtml(text), provider: first.provider, model: first.model };
}

/** Write the page from the project's style and brief. */
export async function generate(name: string, o: AiOpts = {}) {
  const p = projects.get(name);
  o.onProgress?.({ stage: 'designing', detail: `${p.style} / ${p.kind}` });
  const out = await ask(compose({ style: projects.effectiveStyle(p), kind: getKind(p.kind), brief: p.brief, instructions: o.instructions }), o);
  return projects.putHtml(name, out.html, { source: 'ai', provider: out.provider, model: out.model, note: o.instructions ? `generate: ${o.instructions.slice(0, 80)}` : 'generate' });
}

/** Measure the current page in Chrome at phone and desktop widths. */
export async function lint(name: string, widths?: number[]): Promise<LintResult> {
  const p = projects.get(name);
  projects.readHtml(name);
  const r = await render(projectDir(name), { widths, lint: true });
  // The same problem at both widths is one problem: keep the first sighting.
  const seen = new Set<string>();
  const findings = r.flatMap((x) => x.findings).filter((f) => { const k = f.rule + '|' + f.message; if (seen.has(k)) return false; seen.add(k); return true; });
  const value = score(findings);
  projects.setScore(name, value);
  return {
    name, version: p.current, score: value,
    errors: findings.filter((f) => f.level === 'error').length, warnings: findings.filter((f) => f.level === 'warn').length, notes: findings.filter((f) => f.level === 'info').length,
    findings, heights: Object.fromEntries(r.map((x) => [x.width, x.height])),
  };
}

/** Change the current page: your instructions, plus whatever the browser measured as wrong. */
export async function revise(name: string, o: AiOpts & { useLint?: boolean } = {}) {
  const p = projects.get(name);
  const current = projects.readHtml(name);
  let findings: string[] = [];
  if (o.useLint !== false) {
    o.onProgress?.({ stage: 'measuring' });
    findings = (await lint(name)).findings.filter((f) => f.level !== 'info').map(brief);
  }
  if (!findings.length && !o.instructions?.trim()) return { ...p, unchanged: true as const, reason: 'nothing measured as wrong and no instructions given' };
  o.onProgress?.({ stage: 'revising', detail: `${findings.length} measured problem${findings.length === 1 ? '' : 's'}` });
  const out = await ask(compose({ style: projects.effectiveStyle(p), kind: getKind(p.kind), brief: p.brief, current, findings, instructions: o.instructions }), o);
  return projects.putHtml(name, out.html, { source: 'ai', provider: out.provider, model: out.model, note: o.instructions ? `revise: ${o.instructions.slice(0, 80)}` : `revise: ${findings.length} measured problems` });
}

/** Generate, then measure and fix until the page scores `target` or the rounds run out. */
export async function auto(name: string, o: AiOpts & { rounds?: number; target?: number } = {}) {
  const rounds = Math.max(0, Math.min(o.rounds ?? 2, 5)), target = o.target ?? 92;
  await generate(name, o);
  let result = await lint(name);
  const history = [{ version: result.version, score: result.score }];
  const notes: string[] = [];
  for (let i = 0; i < rounds && result.score < target; i++) {
    o.onProgress?.({ stage: 'round', detail: `${i + 1} of ${rounds}, score ${result.score}` });
    // A fix round that fails (cut-off answer, provider down) must not lose the draft we already have.
    try { await revise(name, { ...o, instructions: undefined }); } catch (e: any) { notes.push(`fix round ${i + 1} failed: ${e.message || e}`); o.onProgress?.({ stage: 'round failed', detail: e.message }); break; }
    result = await lint(name);
    history.push({ version: result.version, score: result.score });
  }
  // Keep the best version as the current page: a revision can make things worse.
  const best = history.reduce((a, b) => (b.score > a.score ? b : a));
  if (best.version !== result.version) { projects.restore(name, best.version); result = await lint(name); }
  return { project: projects.get(name), history, notes, lint: result };
}

/** Screenshot the current page. Saved next to the project as shots/<width>.png. */
export async function shoot(name: string, a: { width?: number; fullPage?: boolean; version?: number } = {}) {
  projects.readHtml(name, a.version);
  const width = a.width || 1280;
  const file = a.version ? `versions/${String(a.version).padStart(3, '0')}.html` : '';
  const [r] = await render(projectDir(name), { widths: [width], lint: false, shot: true, fullPage: a.fullPage, file });
  const dir = path.join(projectDir(name), 'shots');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${width}${a.version ? `-v${a.version}` : ''}.png`);
  fs.writeFileSync(out, r.png!);
  return { name, width, height: r.height, path: out, mime: 'image/png', base64: r.png!.toString('base64') };
}
