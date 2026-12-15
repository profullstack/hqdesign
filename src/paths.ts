import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export function home(): string {
  return process.env.HQDESIGN_HOME || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'hqdesign');
}
export function configDir(): string {
  return process.env.HQDESIGN_CONFIG || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'hqdesign');
}
export const projectsDir = () => path.join(home(), 'projects');
export const projectDir = (name: string) => path.join(projectsDir(), name);
export const stylesDir = () => path.join(configDir(), 'styles');
export const tmpDir = () => path.join(home(), 'tmp');
export function ensureDirs() {
  for (const d of [projectsDir(), stylesDir(), tmpDir()]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
}
