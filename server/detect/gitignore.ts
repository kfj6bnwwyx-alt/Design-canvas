/**
 * Whether a project's `.gitignore` would ignore a path, read as text: git is never run. Covers what such a file is
 * written with (`*`, `**`, `?`, a leading or trailing slash, `!`); a character class or an escape is taken as written,
 * and only the one file at the project's root is read.
 */

const MAX_LINES = 500;
const MAX_PATTERN = 200;
/** A pattern with more stars than this is skipped: the file is the project's, and each one is more backtracking. */
const MAX_STARS = 4;

interface Rule {
  match: RegExp;
  negated: boolean;
  foldersOnly: boolean;
}

const literal = (text: string) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&');

/** `*` and `?` stay within one folder name; `**` crosses them. */
function globSource(glob: string): string {
  return glob
    .split(/(\*\*\/|\*\*|\*|\?)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part === '?' ? '[^/]' : literal(part);
    })
    .join('');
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
  const match = new RegExp(`${anchored ? '^' : '(?:^|/)'}${globSource(text)}$`);
  return { match, negated, foldersOnly };
}

/** Whether a path (relative to the project, with `/`) is ignored: it, or a folder it is in, as the last rule to match says. */
export function gitIgnores(gitignore: string): (file: string, isFolder?: boolean) => boolean {
  const rules = gitignore
    .split('\n')
    .slice(0, MAX_LINES)
    .map(ruleOf)
    .filter((r) => r !== null);
  const ignored = (path: string, isFolder: boolean) => {
    const last = rules.findLast((r) => (isFolder || !r.foldersOnly) && r.match.test(path));
    return !!last && !last.negated;
  };
  return (file, isFolder = false) => {
    const parts = file.split('/');
    // Git doesn't look inside an ignored folder, so nothing in one is taken back.
    return parts.some((_, i) => ignored(parts.slice(0, i + 1).join('/'), isFolder || i < parts.length - 1));
  };
}
