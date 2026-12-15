// A project is a folder: project.json, index.html (the current page), versions/NNN.html and the two
// house stylesheets under vendor/, so the folder opens from disk and deploys as it is.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ensureDirs, projectDir, projectsDir } from './paths.ts';
import { getStyle } from './styles.ts';
import type { Style } from './styles.ts';
import { getKind } from './prompt.ts';

export interface Version { n: number; at: string; source: 'ai' | 'agent'; note?: string; provider?: string; model?: string; score?: number; bytes: number }
export interface Project {
  name: string; style: string; kind: string; brief: string;
  /** The style's prompt as changed for this project only. */
  stylePrompt?: string;
  createdAt: string; updatedAt: string; versions: Version[];
}
export interface ProjectInfo extends Project { dir: string; current: number }

const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/;
const require = createRequire(import.meta.url);
const meta = (name: string) => path.join(projectDir(name), 'project.json');

/** Where the house stylesheets live in node_modules. */
export function vendorSources(): { css: string; modern: string } {
  return { css: path.dirname(require.resolve('@profullstack/css')), modern: path.dirname(require.resolve('@profullstack/modern-css/package.json')) };
}

export function writeVendor(dir: string) {
  const src = vendorSources();
  fs.mkdirSync(path.join(dir, 'vendor/css'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'vendor/modern-css'), { recursive: true });
  for (const f of fs.readdirSync(src.css)) if (f.endsWith('.css')) fs.copyFileSync(path.join(src.css, f), path.join(dir, 'vendor/css', f));
  for (const f of ['modern.css', 'functions.css']) if (fs.existsSync(path.join(src.modern, f))) fs.copyFileSync(path.join(src.modern, f), path.join(dir, 'vendor/modern-css', f));
}

function load(name: string): Project {
  if (!NAME_RE.test(name) || !fs.existsSync(meta(name))) throw new Error(`no project "${name}". Run "hqdesign ls" to see projects.`);
  return JSON.parse(fs.readFileSync(meta(name), 'utf8'));
}
function save(p: Project) {
  p.updatedAt = new Date().toISOString();
  fs.writeFileSync(meta(p.name), JSON.stringify(p, null, 2) + '\n');
}
const info = (p: Project): ProjectInfo => ({ ...p, dir: projectDir(p.name), current: p.versions.at(-1)?.n ?? 0 });

export function list(): ProjectInfo[] {
  ensureDirs();
  return fs.readdirSync(projectsDir()).filter((n) => fs.existsSync(meta(n))).map((n) => info(load(n))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export const get = (name: string): ProjectInfo => info(load(name));

export function create(a: { name: string; style: string; kind?: string; brief: string; stylePrompt?: string }): ProjectInfo {
  ensureDirs();
  if (!NAME_RE.test(a.name)) throw new Error('project name: lowercase letters, digits, dots, dashes and underscores, up to 63 characters');
  if (fs.existsSync(meta(a.name))) throw new Error(`project "${a.name}" already exists`);
  if (!a.brief?.trim()) throw new Error('a project needs a brief: what the page is for, who reads it and what they should do');
  const style = getStyle(a.style);
  const kind = getKind(a.kind || style.bestFor[0] || 'landing');
  const now = new Date().toISOString();
  const p: Project = { name: a.name, style: style.id, kind: kind.id, brief: a.brief.trim(), stylePrompt: a.stylePrompt?.trim() || undefined, createdAt: now, updatedAt: now, versions: [] };
  fs.mkdirSync(path.join(projectDir(a.name), 'versions'), { recursive: true });
  writeVendor(projectDir(a.name));
  save(p);
  return info(p);
}

export function update(a: { name: string; style?: string; kind?: string; brief?: string; stylePrompt?: string | null }): ProjectInfo {
  const p = load(a.name);
  if (a.style) { p.style = getStyle(a.style).id; if (a.stylePrompt === undefined) delete p.stylePrompt; }
  if (a.kind) p.kind = getKind(a.kind).id;
  if (a.brief?.trim()) p.brief = a.brief.trim();
  if (a.stylePrompt === null || a.stylePrompt === '') delete p.stylePrompt; else if (a.stylePrompt) p.stylePrompt = a.stylePrompt.trim();
  save(p);
  return info(p);
}

/** The style a project designs with: its library style, with this project's own wording if it has any. */
export function effectiveStyle(p: Project): Style {
  const s = getStyle(p.style);
  return p.stylePrompt ? { ...s, prompt: p.stylePrompt } : s;
}

export function putHtml(name: string, html: string, m: Omit<Version, 'n' | 'at' | 'bytes'>): ProjectInfo {
  const p = load(name);
  if (!/<html[\s>]/i.test(html)) throw new Error('that is not an HTML document (no <html> element)');
  const n = (p.versions.at(-1)?.n ?? 0) + 1;
  const dir = projectDir(name);
  fs.mkdirSync(path.join(dir, 'versions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'versions', String(n).padStart(3, '0') + '.html'), html);
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  if (!fs.existsSync(path.join(dir, 'vendor'))) writeVendor(dir);
  p.versions.push({ n, at: new Date().toISOString(), bytes: Buffer.byteLength(html), ...m });
  save(p);
  return info(p);
}

export function setScore(name: string, value: number) {
  const p = load(name);
  const v = p.versions.at(-1);
  if (v) { v.score = value; save(p); }
}

export function readHtml(name: string, version?: number): string {
  const p = load(name);
  if (!p.versions.length) throw new Error(`project "${name}" has no page yet. Run "hqdesign generate ${name}", or write one with the write op.`);
  const f = version ? path.join(projectDir(name), 'versions', String(version).padStart(3, '0') + '.html') : path.join(projectDir(name), 'index.html');
  if (!fs.existsSync(f)) throw new Error(`project "${name}" has no version ${version}`);
  return fs.readFileSync(f, 'utf8');
}

/** Make an older version the current page again (as a new version, so nothing is lost). */
export function restore(name: string, version: number): ProjectInfo {
  return putHtml(name, readHtml(name, version), { source: 'agent', note: `restored version ${version}` });
}

export function remove(name: string): { removed: string } {
  load(name);
  fs.rmSync(projectDir(name), { recursive: true, force: true });
  return { removed: name };
}

/** Copy the finished page and its stylesheets to a folder you can deploy. */
export function exportTo(name: string, to?: string): { dir: string; files: string[] } {
  readHtml(name);
  const dest = path.resolve(to || `${name}-site`);
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(projectDir(name), 'index.html'), path.join(dest, 'index.html'));
  fs.cpSync(path.join(projectDir(name), 'vendor'), path.join(dest, 'vendor'), { recursive: true });
  return { dir: dest, files: ['index.html', ...fs.readdirSync(path.join(dest, 'vendor')).map((d) => `vendor/${d}/`)] };
}
