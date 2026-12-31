/**
 * Whether a project's `.gitignore` would ignore a path, read as text: git is never run. Covers what such a file is
 * written with (`*`, `**`, `?`, a leading or trailing slash, `!`); a character class or an escape is taken as written,
 * and only the one file at the project's root is read.
 */

import { sharedShare } from '../readBudget.ts';
import { globMatches, globPieces } from './glob.ts';

const MAX_LINES = 500;
const MAX_PATTERN = 200;
/** A pattern with more stars than this is skipped: the file is the project's, and each one is more to go through. */
const MAX_STARS = 4;
/** What matching may take for all the paths asked of one file: tens of thousands, by hundreds of patterns. */
const STEPS = 75_000_000;

interface Rule {
  matches: (path: string) => boolean;
  negated: boolean;
  foldersOnly: boolean;
}

function ruleOf(line: string): Rule | null {
  let text = line.trim();
  if (!text || text.startsWith('#') || text.length > MAX_PATTERN) return null;
  if ((text.match(/\*+/g)?.length ?? 0) > MAX_STARS) return null;
  const negated = text.startsWith('!');
  if (negated) text = text.slice(1);
  const foldersOnly = text.endsWith('/');
  text = text.replace(/\/+$/, '');
  // With a slash in it, a pattern is from the root; without one it names a file or folder at any depth.
  const anchored = text.includes('/');
  text = text.replace(/^\/+/, '');
  if (!text) return null;
  const pieces = globPieces(text);
  return { matches: (path) => globMatches(pieces, path, !anchored), negated, foldersOnly };
}

/**
 * Whether a path (relative to the project, with `/`) is ignored: it, or a folder it is in, as the last rule to match
 * says. The paths asked of have one share between them; from when it runs out nothing is said to be ignored, as without
 * the file, and `ranOut` is told.
 */
export function gitIgnores(gitignore: string, ranOut?: () => void): (file: string, isFolder?: boolean) => boolean {
  const share = sharedShare(STEPS);
  const rules = gitignore
    .split('\n')
    .slice(0, MAX_LINES)
    .map(ruleOf)
    .filter((r) => r !== null);
  const ignored = (path: string, isFolder: boolean) => {
    const last = rules.findLast((r) => (isFolder || !r.foldersOnly) && r.matches(path));
    return !!last && !last.negated;
  };
  // Git doesn't look inside an ignored folder, so nothing in one is taken back. Each is asked about once.
  const folders = new Map<string, boolean>();
  const within = (file: string, isFolder: boolean): boolean => {
    const known = isFolder ? folders.get(file) : undefined;
    if (known !== undefined) return known;
    const slash = file.lastIndexOf('/');
    const says = (slash >= 0 && within(file.slice(0, slash), true)) || ignored(file, isFolder);
    if (isFolder) folders.set(file, says);
    return says;
  };
  return (file, isFolder = false) => {
    const made = share(() => within(file, isFolder));
    if (!made.read) ranOut?.();
    return made.read && made.value;
  };
}
