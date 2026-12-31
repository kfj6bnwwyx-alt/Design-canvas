// A change to files as the person deciding reads it, and as a line in the conversation once it's done.

import path from 'node:path';
import type { FileChange } from './fileChanges.ts';
import { realPath } from './realPath.ts';

type Input = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** What a file tool would change, since the path alone doesn't say: an added `postinstall` is just "package.json". */
export function newText(input: Input): string {
  if (typeof input.content === 'string') return input.content;
  if (typeof input.old_string !== 'string' && !Array.isArray(input.edits)) return '';
  const edits = Array.isArray(input.edits) ? (input.edits as Input[]) : [input];
  return edits.map((e) => `- ${text(e.old_string)}\n+ ${text(e.new_string)}`).join('\n\n');
}

/** A name on one line, so that none can pass for another line of the card. */
const oneLine = (name: string) => name.replace(/[\n\t]/g, (c) => (c === '\n' ? '\\u{a}' : '\\u{9}'));

/** A file's name for the person deciding, which says so if a link makes it some other file. */
export function fileShown(file: string, root: string): string {
  const shown = path.relative(root, path.resolve(root, file));
  const real = realPath(path.resolve(root, file));
  const realRoot = realPath(root) ?? root;
  if (real === path.join(realRoot, shown)) return oneLine(shown);
  return oneLine(`${shown} (a link: this really changes ${real ?? 'a file it would create, wherever the link leads'})`);
}

const UNNAMED = 'a file it did not name';

/** What happens to a file, before its name. */
const DOES: Record<FileChange['kind'], string> = {
  edit: 'Change',
  create: 'New file',
  delete: 'Delete',
  move: 'Move',
  folder: 'Change anything, for the rest of the conversation, in',
  other: 'Unknown change',
};

function heading({ kind, path: file, to }: FileChange, root: string): string {
  const name = (p: string | null | undefined) => (p ? fileShown(p, root) : UNNAMED);
  return `${DOES[kind]}: ${name(file)}${kind === 'move' ? ` → ${name(to)}` : ''}`;
}

/** Every file a request would change and what happens to each, then the new text of each. A plain change is just its file. */
export function changesShown(changes: FileChange[], root: string, besideCommand = false): string {
  const [only] = changes;
  const plain = !besideCommand && changes.length === 1 && only.kind === 'edit' && only.path;
  const headings = changes.map((c) => (plain ? fileShown(plain, root) : heading(c, root)));
  const texts = changes.map((c) => newText({ ...c }));
  if (changes.length === 1) return [headings[0], texts[0]].filter(Boolean).join('\n\n');
  // All the names first: a long change of one would push the next out of sight.
  return [headings.join('\n'), ...headings.flatMap((h, i) => (texts[i] ? [`${h}\n${texts[i]}`] : []))].join('\n\n');
}

/** A path by its last two parts. */
export const shortName = (v: unknown) => (typeof v === 'string' ? v.split('/').slice(-2).join('/') : '');

const DID: Record<FileChange['kind'], string> = {
  edit: 'Changed',
  create: 'Created',
  delete: 'Deleted',
  move: 'Moved',
  folder: 'Changed',
  other: 'Changed',
};

const doneTo = ({ path: file, to }: FileChange) =>
  `${shortName(file) || 'a file'}${to === undefined ? '' : ` → ${shortName(to) || 'somewhere it did not name'}`}`;

/** The line for changes made: what happened, and to which files. */
export function changesDone(changes: FileChange[]): string {
  if (!changes.length) return 'Changed a file';
  if (changes.length === 1) return `${DID[changes[0].kind]} ${doneTo(changes[0])}`;
  const each = changes.map((c) => `${doneTo(c)}${c.kind === 'delete' ? ' (deleted)' : ''}`);
  return `Changed ${changes.length} files: ${each.join(', ')}`;
}
