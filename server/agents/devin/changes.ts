// What one of Devin's tool calls says it would do to files. The Agent Client Protocol names them in up to three places
// (the diffs in its content, its locations, and its raw input, which is Devin's own to shape), and its kinds `move` and
// `delete` say what happens without saying which path is which. Every path is kept, and what isn't plainly an edit is
// never given as one.

import path from 'node:path';
import { isObject } from '../../../src/shared/guards.ts';
import type { FileChange } from '../../claude/fileChanges.ts';

type Json = Record<string, unknown>;

/** The kinds of call that change something. */
export const ACTS = new Set(['execute', 'edit', 'delete', 'move']);

export const objectsIn = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);

export const inputOf = (call: Json): Json => (isObject(call.rawInput) ? call.rawInput : {});

export const nameOf = (call: Json): string =>
  [call.name, call.title].find((v): v is string => typeof v === 'string' && !!v) ?? 'a tool';

export const diffsIn = (call: Json): Json[] => objectsIn(call.content).filter((c) => c.type === 'diff');

/** What the usual text editing tool calls its own plain changes, in an input that says `command` for them. */
const EDITOR_WORDS = new Set(['create', 'str_replace', 'insert', 'undo_edit']);

/** A shell command in a call's input, though its kind may say it's something else. Some write one as a list of words. */
export function commandIn(call: Json): string | null {
  const { command: said } = inputOf(call);
  const command = Array.isArray(said) ? said.map(String).join(' ') : said;
  return typeof command === 'string' && command && !EDITOR_WORDS.has(command) ? command : null;
}

/** A path the input names, and the key it's under. */
interface Named {
  key: string;
  path: string;
}

/** Keys an input names a file under, with no `_`, `-` or capitals. */
const PATH_KEY =
  /(path|paths|file|files|filename|filenames|uri|uris|dest|destination)$|^(from|to|src|dst|source|target)$/;
const TO_KEY = /^(to|dst|dest|destination)$|^(new|to|target|dest|destination)(path|file|filename|uri)$/;
const FROM_KEY = /^(from|src|source)$|^(old|from|src|source)(path|file|filename|uri)$/;

const DEEPEST = 6;

/** Every path in a value, wherever it is, by the name of its key. */
function pathsIn(v: unknown, key = '', depth = 0): Named[] {
  if (typeof v === 'string') return v && PATH_KEY.test(key) ? [{ key, path: v }] : [];
  if (depth > DEEPEST) return [];
  if (Array.isArray(v)) return v.flatMap((item) => pathsIn(item, key, depth + 1));
  if (!isObject(v)) return [];
  return Object.entries(v).flatMap(([k, item]) => pathsIn(item, k.replace(/[_-]/g, '').toLowerCase(), depth + 1));
}

const PLAIN_FIELDS = new Set(['type', 'path', 'oldText', 'newText', '_meta']);
const PLAIN_WORDS = new Set(['add', 'create', 'edit', 'modify', 'update']);

/** What happens to a diff's file. The protocol has only its texts, so anything more said of it is past telling. */
function kindOf(diff: Json): FileChange['kind'] {
  const said = isObject(diff._meta) ? (diff._meta.kind ?? null) : null;
  if (said === 'delete') return 'delete';
  const plain = said === null || PLAIN_WORDS.has(String(said));
  if (!plain || Object.keys(diff).some((k) => !PLAIN_FIELDS.has(k))) return 'other';
  return (diff.oldText ?? null) === null ? 'create' : 'edit';
}

function diffChange(diff: Json): FileChange {
  const file = typeof diff.path === 'string' && diff.path ? diff.path : null;
  const text = String(diff.newText ?? '');
  if ((diff.oldText ?? null) === null) return { kind: kindOf(diff), path: file, content: text };
  return { kind: kindOf(diff), path: file, old_string: String(diff.oldText), new_string: text };
}

/** Each path once, whichever way it's written. */
function distinct(named: Named[], root: string, known: (string | null)[] = []): Named[] {
  const seen = new Set(known.filter((p) => p !== null).map((p) => path.resolve(root, p)));
  return named.filter((n) => {
    const at = path.resolve(root, n.path);
    return !seen.has(at) && !!seen.add(at);
  });
}

/** Everywhere a call names a file but its diffs' own paths. */
function namedIn(call: Json): Named[] {
  const beyond = diffsIn(call).map(({ path: _own, ...rest }) => rest);
  return [...pathsIn(call.locations), ...pathsIn(inputOf(call)), ...pathsIn(beyond)];
}

/** Every file a call names, each as it's written. */
export const filesNamed = (call: Json): string[] => [...new Set(namedIn(call).map((n) => n.path))];

/** Which end of a move is which: by what the input calls them, else in the order they're named. */
function moveIn(named: Named[], root: string): { from: string | null; to: string | null } {
  const same = (a: string, b: string) => path.resolve(root, a) === path.resolve(root, b);
  const to = named.find((n) => TO_KEY.test(n.key))?.path;
  const from = named.find((n) => FROM_KEY.test(n.key))?.path ?? named.find((n) => !to || !same(n.path, to))?.path;
  const next = named.find((n) => !from || !same(n.path, from))?.path;
  return { from: from ?? null, to: to ?? next ?? null };
}

const isUnclear = (call: Json) =>
  (Array.isArray(call.content) &&
    call.content.some((c) => !isObject(c) || !['diff', 'content'].includes(String(c.type)))) ||
  ((call.rawInput ?? null) !== null && !isObject(call.rawInput));

/** A call's changes by its kind, without what can't be told. */
function changesByKind(call: Json, root: string): FileChange[] {
  const diffs = diffsIn(call).map(diffChange);
  const named = namedIn(call);
  const others = (kind: FileChange['kind'], known: (string | null)[]) =>
    distinct(named, root, known).map((n): FileChange => ({ kind, path: n.path }));
  const inDiffs = diffs.map((d) => d.path);
  if (call.kind === 'move') {
    const { from, to } = moveIn(
      [...named, ...inDiffs.map((p) => ({ key: '', path: p ?? '' }))].filter((n) => n.path),
      root,
    );
    return [{ kind: 'move', path: from, to }, ...diffs, ...others('other', [from, to, ...inDiffs])];
  }
  if (call.kind === 'delete')
    return [...diffs.map((d) => ({ ...d, kind: 'delete' as const })), ...others('delete', inDiffs)];
  if (call.kind === 'edit') return [...diffs, ...others(diffs.length ? 'other' : 'edit', inDiffs)];
  return [...diffs, ...others('other', inDiffs)].map((c) => ({ ...c, kind: c.kind === 'delete' ? c.kind : 'other' }));
}

/** Everything a call says it would do to files; one that can't be told, or isn't said, is there without a name. */
export function devinChanges(call: Json, root: string): FileChange[] {
  const changes = changesByKind(call, root);
  if (changes.length && !isUnclear(call)) return changes;
  return [...changes, { kind: call.kind === 'delete' && !changes.length ? 'delete' : 'other', path: null }];
}
