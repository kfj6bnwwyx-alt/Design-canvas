// Which files an edit is likely written to, and which of those look made by a build (server/detect/generated.ts finds
// what does): the same guess for Claude, in an edit's context, and for the person, on its row. Pure.

import type { Generated, ProjectContext } from './context.ts';
import type { Edit } from './edit.ts';

/** Folders a build writes, by name; `public/build` and the like are matched by their two last names. */
export const BUILD_NAMES = new Set([
  'dist',
  'build',
  'out',
  '_site',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  '.output',
  '.vercel',
  '.netlify',
]);
const BUILD_PATHS = ['public/build', 'public/dist', 'static/build', 'static/dist'];

/** Folders whose own folders are named after pages and components, where `out-of-stock` is a page and no build. */
const HOLDS_SOURCE = new Set(['src', 'app', 'pages', 'components', 'routes', 'views', 'content', 'templates']);
/** Folders whose own folders are projects, where `build-tools` is one. */
const HOLDS_PROJECTS = new Set(['packages', 'apps', 'libs', 'tools']);

/** A build kept beside another under a name of its own: `dist-next`, `build-prod`, `out-tsc`. */
function isNamedBuild(folder: string): boolean {
  const parts = folder.split('/');
  const name = parts.pop() ?? '';
  // No word starts so. The other two are words, and so may name something people write.
  if (/^dist-./.test(name)) return true;
  return (
    /^(?:build|out)-./.test(name) && !HOLDS_PROJECTS.has(parts.at(-1) ?? '') && !parts.some((p) => HOLDS_SOURCE.has(p))
  );
}

export const BY_NAME = 'a build folder, by its name';

export const isBuildFolder = (folder: string) =>
  BUILD_NAMES.has(folder.slice(folder.lastIndexOf('/') + 1)) ||
  isNamedBuild(folder) ||
  BUILD_PATHS.some((p) => folder === p || folder.endsWith(`/${p}`));

/** The folder, of those a path is in, that is a build folder by its name. */
export function buildFolderOf(file: string): string | null {
  const parts = file.split('/').slice(0, -1);
  const at = parts.findIndex((_, i) => isBuildFolder(parts.slice(0, i + 1).join('/')));
  return at < 0 ? null : parts.slice(0, at + 1).join('/');
}

/** Why a file the context names looks generated, from what was found: by itself, or by the folder it is in. */
export function whyGenerated(found: Generated, file: string): string | null {
  if (found.files[file]) return found.files[file];
  const folder = Object.keys(found.folders).find((f) => file.startsWith(`${f}/`)) ?? buildFolderOf(file);
  return folder ? `in ${folder}, ${found.folders[folder] ?? BY_NAME}` : null;
}

/** The components whose names match the element's classes (`card-header` → `CardHeader`). */
export function componentsFor(e: Edit, components: ProjectContext['components']): ProjectContext['components'] {
  const words = new Set(
    (e.element?.classes ?? '')
      .split(/\s+/)
      .map((c) => c.replace(/[^a-z0-9]/gi, '').toLowerCase())
      .filter((c) => c.length > 2),
  );
  return components.filter((c) => words.has(c.name.toLowerCase()));
}

/** The files named for one edit that look generated, each with why: where it is, and what it would be written to. */
export function generatedAmong(e: Edit, found: Generated | undefined, named: string[]): Record<string, string> {
  const source = e.element?.source?.replace(/(:\d+)+$/, '');
  const out: Record<string, string> = {};
  for (const file of source ? [source, ...named] : named) {
    const why = whyGenerated(found ?? { folders: {}, files: {} }, file);
    if (why) out[file] = why;
  }
  return out;
}

/** What an edit's row says where what it would be written to looks generated; null where nothing does. */
export function generatedWarning(e: Edit, ctx: ProjectContext | null): string | null {
  if (!ctx?.generated) return null;
  const declared = e.token ? (e.token.declaredIn ?? ctx.tokenFiles[e.token.name] ?? []) : [];
  const named = [...declared, ...componentsFor(e, ctx.components).map((c) => c.file)];
  const files = Object.entries(generatedAmong(e, ctx.generated, named)).map(([file, why]) => `${file} (${why})`);
  const own = ctx.generated.projectFolder;
  if (own) files.push(`the project folder itself (${own}, a build folder by its name)`);
  return files.length ? `Looks generated, so a build would overwrite a change to it: ${files.join(', ')}.` : null;
}
