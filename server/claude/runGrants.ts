import fs from 'node:fs';
import path from 'node:path';

type Input = Record<string, unknown>;

/** The tools that change one file, which is the only kind of action a yes can be kept for. */
const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

/**
 * Files whose change does more than it says: it runs on install, in a build, in a shell or in CI, or holds secrets.
 * Each is always asked about, whatever was allowed beside it.
 */
const NAMES = /^(package(-lock)?\.json|npm-shrinkwrap\.json|.*\.lock|.*\.lockb|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/i;
const BUILD =
  /^(dockerfile|makefile|justfile|procfile|.*\.(sh|bash|zsh|fish|ps1|bat|cmd|command)|.*\.config\.[cm]?[jt]s|tsconfig.*\.json)$/i;

/** Where a path really leads, for a file that may not exist yet; null when a link leads nowhere yet. */
function realPath(file: string): string | null {
  try {
    return fs.realpathSync(file);
  } catch {
    try {
      if (fs.lstatSync(file).isSymbolicLink()) return null;
    } catch {
      // not there at all: its folder decides
    }
    const parent = path.dirname(file);
    if (parent === file) return file;
    const real = realPath(parent);
    return real && path.join(real, path.basename(file));
  }
}

/** What a yes for the rest of a run would cover: a kind of change in one folder. */
export interface Grant {
  /** What two requests share when one is covered by the other's yes. */
  key: string;
  /** In words, for the button's explanation. */
  scope: string;
}

/**
 * What a yes "for this run" would cover for this request, or null when it can't be kept: anything but a plain change to
 * an ordinary file of the project (a command, a fetch or a search, a file outside the project or through a link,
 * a hidden file or folder, or one that is run or installed from). The grant is the same tool in the same folder, so
 * allowing `Edit` on `src/Card.tsx` covers `Edit` on `src/Button.tsx` and nothing else.
 */
export function grantFor(tool: string, input: Input, root: string): Grant | null {
  if (!FILE_TOOLS.has(tool) || typeof input.file_path !== 'string') return null;
  const file = path.resolve(root, input.file_path);
  const realRoot = realPath(root) ?? root;
  const real = realPath(file);
  const relative = path.relative(realRoot, real ?? '');
  // Inside the project, and not by way of a link.
  if (!real || !relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  if (real !== path.join(realRoot, path.relative(root, file))) return null;
  const parts = relative.split(path.sep);
  const name = parts[parts.length - 1];
  if (parts.some((p) => p.startsWith('.') || p === 'node_modules')) return null;
  if (NAMES.test(name) || BUILD.test(name)) return null;
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
  return {
    key: `${tool}\0${folder}`,
    scope: `${tool} on files in ${folder === '.' ? 'the project’s top folder' : folder}`,
  };
}

/** The yeses kept for the run in progress: in memory, gone when it ends, and never read or written anywhere. */
export class RunGrants {
  private readonly kept = new Set<string>();

  covers(grant: Grant | null): boolean {
    return !!grant && this.kept.has(grant.key);
  }

  keep(grant: Grant): void {
    this.kept.add(grant.key);
  }

  clear(): void {
    this.kept.clear();
  }
}
