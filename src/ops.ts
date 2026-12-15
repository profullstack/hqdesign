// One vocabulary for every surface: the API's RPC endpoint, the MCP tools, the CLI, the TUI and the
// web app all call these operations by name.
import { z } from 'zod';
import * as styles from './styles.ts';
import * as projects from './projects.ts';
import * as design from './design.ts';
import { KINDS, compose, getKind } from './prompt.ts';

export interface Ctx { onProgress?: (p: design.Progress) => void }
export interface Op { description: string; schema: z.ZodObject<any>; write: boolean; slow?: boolean; run: (args: any, ctx: Ctx) => Promise<unknown> | unknown }
const op = <S extends z.ZodObject<any>>(description: string, schema: S, write: boolean, run: (args: z.infer<S>, ctx: Ctx) => Promise<unknown> | unknown, slow = false): Op => ({ description, schema, write, run, slow });

const name = z.string().describe('project name');
const styleId = z.string().describe('style id from the styles op');
const theme = z.enum(['light', 'dark', 'auto']);
const ai = { provider: z.enum(['c0mpute', 'openai', 'anthropic']).optional().describe('use only this provider (default: c0mpute first, then OpenAI/Anthropic)'), model: z.string().optional().describe('model id for that provider') };
const brief = (s: styles.Style) => ({ id: s.id, name: s.name, category: s.category, look: s.look, theme: s.theme, bestFor: s.bestFor, summary: s.summary, custom: !!s.custom, base: s.base });

export const ops: Record<string, Op> = {
  styles: op('List the style library: every design direction you can pick, built in or saved by you.', z.object({ category: z.string().optional() }), false,
    (a) => styles.listStyles().filter((s) => !a.category || s.category.toLowerCase() === a.category.toLowerCase()).map(brief)),
  style_get: op('One style in full, including its prompt text.', z.object({ id: styleId }), false, (a) => styles.getStyle(a.id)),
  style_save: op('Save a style of your own. Start from any style with "from", then replace its prompt or add lines with "append". Saving under a built-in id changes that built-in for you.', z.object({
    id: z.string().describe('id for your style, e.g. clarity-fintech'), from: styleId.optional().describe('style to start from'),
    name: z.string().optional(), category: z.string().optional(), summary: z.string().optional(),
    look: z.string().nullable().optional().describe('data-look from @profullstack/css, or null for the plain house theme'), theme: theme.optional(),
    bestFor: z.array(z.string()).optional(), prompt: z.string().optional().describe('the full prompt text'), append: z.string().optional().describe('lines to add to the prompt'),
  }), true, (a) => styles.saveStyle(a)),
  style_remove: op('Delete a saved style. A changed built-in goes back to the original.', z.object({ id: styleId }), true, (a) => styles.removeStyle(a.id)),
  kinds: op('Page kinds (landing, waitlist, pricing, docs, portfolio, shop, dashboard, blog) and what each contains.', z.object({}), false, () => KINDS),
  prompt: op('The full design prompt for a style, page kind and brief, without running a model. Hand it to any coding agent, or use it yourself and save the result with write.', z.object({
    style: styleId, kind: z.string().optional(), brief: z.string().describe('what the page is for, who reads it, what they should do'), stylePrompt: z.string().optional().describe('the style prompt reworded for this one use'),
  }), false, (a) => { const s = styles.getStyle(a.style); return compose({ style: a.stylePrompt ? { ...s, prompt: a.stylePrompt } : s, kind: getKind(a.kind || s.bestFor[0] || 'landing'), brief: a.brief }); }),

  projects: op('List projects with their style, version count and last lint score.', z.object({}), false, () => projects.list()),
  project_get: op('One project: brief, style, versions and where its files are.', z.object({ name }), false, (a) => projects.get(a.name)),
  project_create: op('Start a project: a name, a style and a brief. Then generate it, or write the page yourself.', z.object({
    name, style: styleId, kind: z.string().optional().describe('page kind; default is the style\'s first suggestion'), brief: z.string(), stylePrompt: z.string().optional().describe('the style prompt reworded for this project only'),
  }), true, (a) => projects.create(a)),
  project_update: op('Change a project\'s style, page kind, brief or its own wording of the style prompt (stylePrompt: null goes back to the library wording).', z.object({ name, style: styleId.optional(), kind: z.string().optional(), brief: z.string().optional(), stylePrompt: z.string().nullable().optional() }), true, (a) => projects.update(a)),
  project_remove: op('Delete a project and all its versions. Cannot be undone.', z.object({ name }), true, (a) => projects.remove(a.name)),

  generate: op('Have a model design the page from the project\'s style and brief. Makes a new version.', z.object({ name, instructions: z.string().optional().describe('extra direction for this run'), ...ai }), true, (a, c) => design.generate(a.name, { ...a, onProgress: c.onProgress }), true),
  revise: op('Have a model change the current page: your instructions plus every problem measured in Chrome. Makes a new version.', z.object({ name, instructions: z.string().optional(), useLint: z.boolean().optional().describe('measure first and include the problems (default true)'), ...ai }), true, (a, c) => design.revise(a.name, { ...a, onProgress: c.onProgress }), true),
  auto: op('Generate, then measure and fix in rounds until the page scores the target. Keeps the best version.', z.object({ name, rounds: z.number().int().min(0).max(5).optional().describe('fix rounds after the first draft (default 2)'), target: z.number().int().min(1).max(100).optional().describe('lint score to stop at (default 92)'), instructions: z.string().optional(), ...ai }), true, (a, c) => design.auto(a.name, { ...a, onProgress: c.onProgress }), true),
  write: op('Save a page you wrote yourself as the project\'s next version (the agent-as-designer path: get the prompt op, write the HTML, save it here, then lint and shoot).', z.object({ name, html: z.string().describe('the complete HTML document'), note: z.string().optional() }), true, (a) => projects.putHtml(a.name, a.html, { source: 'agent', note: a.note })),
  read: op('The current page\'s HTML, or an older version\'s.', z.object({ name, version: z.number().int().min(1).optional() }), false, (a) => ({ name: a.name, version: a.version ?? projects.get(a.name).current, html: projects.readHtml(a.name, a.version) })),
  restore: op('Make an older version the current page again.', z.object({ name, version: z.number().int().min(1) }), true, (a) => projects.restore(a.name, a.version)),
  lint: op('Measure the current page in headless Chrome at 375px and 1280px: sideways scroll, contrast, small text, tap targets, headings, labels, invented classes, hard-coded colors. Returns findings and a score out of 100.', z.object({ name, widths: z.array(z.number().int().min(240).max(3840)).optional() }), false, (a) => design.lint(a.name, a.widths), true),
  shoot: op('Screenshot the current page at a width (default 1280, full page). Look at it before calling a design done.', z.object({ name, width: z.number().int().min(240).max(3840).optional(), fullPage: z.boolean().optional(), version: z.number().int().min(1).optional() }), false, (a) => design.shoot(a.name, a), true),
  export: op('Copy the finished page and its stylesheets to a folder you can deploy.', z.object({ name, to: z.string().optional().describe('destination folder (default ./<name>-site)') }), true, (a) => projects.exportTo(a.name, a.to)),
};

export async function call(opName: string, args: unknown = {}, ctx: Ctx = {}): Promise<any> {
  const o = ops[opName];
  if (!o) throw new Error(`unknown operation "${opName}"`);
  const parsed = o.schema.safeParse(args ?? {});
  if (!parsed.success) throw new Error(`${opName}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'args'}: ${i.message}`).join('; ')}`);
  return o.run(parsed.data, ctx);
}
