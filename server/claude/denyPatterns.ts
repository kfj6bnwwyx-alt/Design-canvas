// The patterns inside a deny rule of the person's own (denyRules.ts): a command's, a path's and a site's. Each is read
// so that where Claude Code's own reading isn't certain, more is matched rather than less, and one that can't be read
// at all is null, which its rule takes for "everything the tool does". No pattern becomes a regular expression.

import path from 'node:path';
import { realPath } from './realPath.ts';

/** Where a rule's paths start from. */
export interface Places {
  /** The project's folder, where a run works. */
  root: string;
  home: string;
}

/** Whether `text` is what `glob` says, `*` standing for any run of characters and `?` for one. */
function wild(glob: string, text: string): boolean {
  let g = 0;
  let star = -1;
  let from = 0;
  for (let t = 0; t < text.length; ) {
    if (glob[g] === '*') {
      star = g++;
      from = t;
    } else if (g < glob.length && (glob[g] === '?' || glob[g] === text[t])) {
      g++;
      t++;
    } else if (star >= 0) {
      g = star + 1;
      t = ++from;
    } else return false;
  }
  return /^\**$/.test(glob.slice(g));
}

export const matchesName = (glob: string, name: string) => wild(glob.toLowerCase(), name.toLowerCase());

/** A command as it would run, near enough to look for words in: no quotes or escapes, one space between words, one case. */
const plain = (command: string) =>
  command
    .replace(/\\\r?\n/g, '')
    .replace(/[\\'"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const isWordChar = (ch: string | undefined) => !!ch && /[\w-]/.test(ch);

/** Where `part` next is in `text` from `from`, its ends at a word's where asked; -1 for nowhere. */
function find(text: string, part: string, from: number, starts: boolean, ends: boolean): number {
  for (let at = text.indexOf(part, from); at >= 0; at = text.indexOf(part, at + 1)) {
    const fits = (!starts || !isWordChar(text[at - 1])) && (!ends || !isWordChar(text[at + part.length]));
    if (fits) return at;
  }
  return -1;
}

/**
 * What a command rule matches: `rm *`, `git push:*`, `npm run build`. Looked for at the start of any word, so it's found
 * after `&&`, in `$(…)` and behind `sudo`; and one with no `*` matches with more after it. Null for one that names an
 * input instead (`run_in_background:true`).
 */
export function commandPattern(spec: string): ((command: string) => boolean) | null {
  const open = /:?\*$/.test(spec) && !/\s\*$/.test(spec);
  const text = plain(spec.replace(/:\*$/, '*'));
  if (/^\w+:\S/.test(spec) && !/:\*$/.test(spec)) return null;
  const parts = text.split('*').map((p) => p.trim());
  const words = parts.filter(Boolean);
  if (!words.length) return () => true;
  return (command) => {
    const line = plain(command);
    let from = 0;
    return words.every((word, i) => {
      const first = i === 0 && !!parts[0];
      const last = i === words.length - 1 && !open;
      const at = find(line, word, from, first, last);
      from = at + word.length;
      return at >= 0;
    });
  };
}

const segments = (p: string) => p.split('/').filter(Boolean);

/** Whether the pattern's segments match the path's, or a folder the path is in. `**` is any number of segments. */
function underSegments(glob: string[], at: string[]): boolean {
  let reached = new Set([0]);
  const past = (set: Set<number>) => {
    for (const g of set) if (glob[g] === '**') set.add(g + 1);
    return set;
  };
  past(reached);
  for (const segment of at) {
    if (reached.has(glob.length)) return true;
    const next = new Set<number>();
    for (const g of reached) {
      if (glob[g] === '**') next.add(g);
      else if (g < glob.length && wild(glob[g], segment)) next.add(g + 1);
    }
    reached = past(next);
  }
  return reached.has(glob.length);
}

const same = (p: string) => p.normalize('NFC').toLowerCase();

/** The folders a path rule starts from, and what of it follows. A leading `/` is the project's or the settings' folder, so both. */
function startsAt(spec: string, { root, home }: Places): { bases: string[]; rest: string } {
  if (spec.startsWith('//')) return { bases: ['/'], rest: spec.slice(2) };
  if (spec === '~' || spec.startsWith('~/')) return { bases: [home], rest: spec.slice(2) };
  if (spec.startsWith('/')) return { bases: [root, path.join(home, '.claude')], rest: spec.slice(1) };
  if (spec.startsWith('./')) return { bases: [root], rest: spec.slice(2) };
  return { bases: [root], rest: `**/${spec}` };
}

/**
 * What a path rule matches: a file, or anything in a folder it names, by the path as given and by where it really
 * leads. Null for a pattern with more in it than `*`, `**` and `?`.
 */
export function pathPattern(spec: string, places: Places): ((file: string) => boolean) | null {
  const text = spec.trim();
  if (!text || /[[\]{}!\\]/.test(text) || /^~[^/]/.test(text) || segments(text).includes('..')) return null;
  const { bases, rest } = startsAt(text, places);
  const all = new Set(bases.flatMap((b) => [b, realPath(b) ?? b]));
  const globs = [...all].map((b) => [
    // A folder's own name is never a pattern, whatever is in it.
    ...segments(same(b)).map((name) => ({ name })),
    ...segments(same(rest)),
  ]);
  const split = globs.map((g) => ({
    base: g.flatMap((s) => (typeof s === 'string' ? [] : [s.name])),
    glob: g.filter((s): s is string => typeof s === 'string'),
  }));
  return (file) => {
    const given = path.resolve(places.root, file.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, places.home));
    const real = realPath(given);
    // A link that leads nowhere yet could lead to it.
    if (!real) return true;
    return [given, real].some((p) => {
      const at = segments(same(p));
      return split.some(
        ({ base, glob }) => base.every((s, i) => s === at[i]) && underSegments(glob, at.slice(base.length)),
      );
    });
  };
}

/** The words of a command that could be a file's name. */
export const wordsOf = (command: string): string[] =>
  command
    .replace(/\\\r?\n/g, '')
    .replace(/[\\'"]/g, '')
    .split(/[\s;&|<>()=`,]+/)
    .filter(Boolean);

/** What a `domain:` rule matches: that site and what's under it. Null for one that isn't a site's name. */
export function sitePattern(spec: string): ((host: string) => boolean) | null {
  const site = /^domain:\s*([\w.*-]+)$/i.exec(spec.trim())?.[1].toLowerCase();
  if (!site) return null;
  return (host) => {
    const name = host.toLowerCase().replace(/\.$/, '');
    return wild(site, name) || wild(`*.${site}`, name);
  };
}
