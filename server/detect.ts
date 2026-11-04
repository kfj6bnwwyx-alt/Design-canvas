import path from 'node:path';
import type { ProjectInfo } from '../src/shared/project.ts';
import { detectCss } from './detect/css.ts';
import { asRecord, isFile, readJson } from './detect/files.ts';
import { frameworkNote, frameworkOf } from './detect/framework.ts';

/**
 * Read the target project's framework and CSS framework from its files
 * (SPEC.md section 3). Never runs project code: package.json, config file
 * names and CSS `@theme` blocks are read as text.
 */
export async function detectProject(dir: string): Promise<ProjectInfo> {
  const root = await findRoot(dir);
  if (!root) return { root: null, framework: 'unknown', css: 'none', notes: [`No package.json found from ${dir}.`] };

  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const framework = frameworkOf((name) => name in deps);
  const { note, ...css } = await detectCss(root, deps);
  return { root, framework, ...css, notes: [frameworkNote(framework), note] };
}

/** The folder with the nearest package.json, from `dir` up a few levels. */
async function findRoot(dir: string): Promise<string | null> {
  let at = path.resolve(dir);
  for (let i = 0; i < 6; i++) {
    if (await isFile(path.join(at, 'package.json'))) return at;
    const up = path.dirname(at);
    if (up === at) break;
    at = up;
  }
  return null;
}
