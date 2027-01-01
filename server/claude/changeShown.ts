// A change to files as the person deciding reads it, and as a line in the conversation once it's done.

import path from 'node:path';
import { isObject } from '../../src/shared/guards.ts';
import { anything, isFlag, isNumber, isText, type Shape, unreadIn, unreadShown } from '../agents/knownShape.ts';
import { type FileChange, goesUp, hasOtherName } from './fileChanges.ts';
import { realPath } from './realPath.ts';

type Input = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** Characters that don't show or that reorder the text around them, written out, so what's read is what would run. */
export const withHiddenShown = (text: string) =>
  text.replace(
    /[\p{Zl}\p{Zp}\u3164\u2800\u115f\u1160\uffa0]|[^\P{C}\n\t]/gu,
    (c) => `\\u{${c.codePointAt(0)?.toString(16)}}`,
  );

/** What a card shows of a command some other way (cardNotes.ts), and how long it may take, which changes nothing. */
const SHOWN_APART: Shape = {
  command: isText,
  changes: anything,
  description: isText,
  reason: isText,
  cwd: isText,
  network: isObject,
  run_in_background: isFlag,
  dangerouslyDisableSandbox: isFlag,
  timeout: isNumber,
};

/** Whatever else came with a command, so that nothing is allowed that the person wasn't shown. */
export function alsoSaid(input: Input): string {
  const unread = unreadIn(input, SHOWN_APART);
  return unread.length ? `It also said:\n${unreadShown(unread)}` : '';
}

/** What a file tool would change, since the path alone doesn't say: an added `postinstall` is just "package.json". */
export function newText(input: Input): string {
  if (typeof input.content === 'string') return input.content;
  if (typeof input.old_string !== 'string' && !Array.isArray(input.edits)) return '';
  const edits = Array.isArray(input.edits) ? (input.edits as Input[]) : [input];
  const shown = (e: Input) =>
    `${e.replace_all === true ? '(every match in the file)\n' : ''}- ${text(e.old_string)}\n+ ${text(e.new_string)}`;
  return edits.map(shown).join('\n\n');
}

/** Line breaks, tabs and spaces that pass for the plain one: none may make a name look like another, or like two. */
const DISGUISES = /[\n\t\p{Zl}\p{Zp}\u3164]|(?! )\p{Zs}/gu;

const written = (name: string) => name.replace(DISGUISES, (c) => `\\u{${c.codePointAt(0)?.toString(16)}}`);

/** What else is true of where a name leads, or nothing. */
function aside(file: string, shown: string, root: string): string {
  if (goesUp(file)) return ' (a path with .. in it, which a link can lead somewhere else)';
  const real = realPath(path.resolve(root, file));
  if (real !== path.join(realPath(root) ?? root, shown))
    return ` (a link: this really changes ${written(real ?? 'a file it would create, wherever the link leads')})`;
  return hasOtherName(real) ? ' (it has another name on the disk, which changes too)' : '';
}

/** A file's name for the person deciding, which says so if it's some other file too. */
export function fileShown(file: string, root: string): string {
  const shown = goesUp(file) ? file : path.relative(root, path.resolve(root, file));
  const name = written(shown);
  return `${name.includes('→') ? `"${name}"` : name}${aside(file, shown, root)}`;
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
  unread: 'The agent sent something the canvas doesn’t recognise',
};

function heading({ kind, path: file, to }: FileChange, root: string): string {
  if (kind === 'unread') return DOES.unread;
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
  unread: 'Changed',
};

const doneTo = ({ path: file, to }: FileChange) =>
  `${shortName(file) || 'a file'}${to === undefined ? '' : ` → ${shortName(to) || 'somewhere it did not name'}`}`;

/** The line for changes made: what happened, and to which files. */
export function changesDone(all: FileChange[]): string {
  const changes = all.filter((c) => c.kind !== 'unread');
  if (!changes.length) return 'Changed a file';
  if (changes.length === 1) return `${DID[changes[0].kind]} ${doneTo(changes[0])}`;
  const each = changes.map((c) => `${doneTo(c)}${c.kind === 'delete' ? ' (deleted)' : ''}`);
  return `Changed ${changes.length} files: ${each.join(', ')}`;
}
