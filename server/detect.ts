import path from 'node:path';
import type { ProjectInfo } from '../src/shared/project.ts';
import { detectCss } from './detect/css.ts';
import { asRecord, isFile, readJsonReport } from './detect/files.ts';
import { frameworkNote, frameworkOf, unreadablePackage } from './detect/framework.ts';
import { detectLoose } from './detect/loose.ts';
import { detectVersions, versionsNote } from './detect/versions.ts';
import { notingUnread, unreadNote } from './readBudget.ts';

/**
 * Read the target project's framework and CSS framework from its files
 * (SPEC.md section 3). Never runs project code: package.json, config file
 * names and CSS `@theme` blocks are read as text.
 */
export async function detectProject(dir: string): Promise<ProjectInfo> {
  const { value: project, unread } = await notingUnread(() => detect(dir));
  const note = unreadNote(unread);
  return note ? { ...project, notes: [...project.notes, note] } : project;
}

async function detect(dir: string): Promise<ProjectInfo> {
  const root = await findRoot(dir);
  if (!root) return detectWithoutPackage(dir);

  const { json: pkg, problem } = await readJsonReport(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const framework = frameworkOf((name) => name in deps);
  const versions = await detectVersions(root, deps);
  const { note, ...css } = await detectCss(root, deps);
  const found = problem ? unreadablePackage(problem) : frameworkNote(framework);
  const notes = [found, versionsNote(versions), note].filter((n): n is string => n !== null);
  return { root, framework, ...(Object.keys(versions).length > 0 && { versions }), ...css, notes };
}

/** What a folder with nothing to detect says: true of a plain folder of static files, with no path in it. */
const NOTHING_DETECTED =
  'No package.json here or in a folder above, and no Tailwind or Bootstrap found in the folder: edits are plain CSS values.';

/** No package.json: a folder whose own files show Tailwind or Bootstrap is still read; otherwise nothing is known. */
async function detectWithoutPackage(dir: string): Promise<ProjectInfo> {
  const folder = path.resolve(dir);
  const found = await detectLoose(folder);
  if (!found) return { root: null, framework: 'unknown', css: 'none', notes: [NOTHING_DETECTED] };
  const { note, ...css } = await detectCss(folder, found.deps);
  return { root: folder, framework: 'html', ...css, notes: [found.note, note] };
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
