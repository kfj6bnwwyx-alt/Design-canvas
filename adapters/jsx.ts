// JSX, whichever framework renders it (React, Preact, Solid): the opening tags of host elements, which are the ones
// with a lowercase name. A component (`Card`, `motion.div`) and a fragment put no element of their own on the page.

import { SOURCE_ATTRIBUTE } from '../src/shared/sourcePlace.ts';
import type { Adapter, FileRead, OpeningTag } from './adapter.ts';

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as Partial<Node>).type === 'string';

const isNamed = (v: unknown, name: string): boolean => isNode(v) && v.type === 'JSXIdentifier' && v.name === name;

/** Whether the author wrote the attribute already: theirs is left. */
const isMarked = (tag: Node): boolean =>
  (tag.attributes as Node[]).some((a) => a.type === 'JSXAttribute' && isNamed(a.name, SOURCE_ATTRIBUTE));

/** The name of a host element's opening tag; null for a component's, or anything else. */
function hostName(node: Node): Node | null {
  if (node.type !== 'JSXOpeningElement' || !isNode(node.name) || node.name.type !== 'JSXIdentifier') return null;
  return /^[a-z]/.test(String(node.name.name)) ? node.name : null;
}

/** Every node of a tree, without recursion: JSX is written deep. */
function* nodesOf(tree: unknown): Generator<Node> {
  const waiting = [tree];
  while (waiting.length) {
    const next = waiting.pop();
    if (Array.isArray(next)) waiting.push(...next);
    else if (isNode(next)) {
      yield next;
      waiting.push(...Object.values(next).filter((v) => typeof v === 'object'));
    }
  }
}

const nameIn = (id: unknown): string[] =>
  isNode(id) && id.type === 'Identifier' && /^[A-Z]/.test(String(id.name)) ? [String(id.name)] : [];

/** The names with a capital that a statement declares, none that only types have: nothing holds those as it runs. */
function namesIn(statement: Node): string[] {
  if (statement.declare === true) return [];
  if (statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') return nameIn(statement.id);
  if (statement.type !== 'VariableDeclaration') return [];
  return (statement.declarations as Node[]).flatMap((d) => nameIn(d.id));
}

/** Whether a file's default export is a component with no name of its own, in calls or not. */
function isUnnamed(value: unknown): boolean {
  if (!isNode(value)) return false;
  if (value.type === 'CallExpression') return isUnnamed((value.arguments as unknown[])[0]);
  return value.type === 'ArrowFunctionExpression' || (/^(?:Function|Class)/.test(value.type) && !value.id);
}

/** None where the default has no name: the canvas calls that one by the file's, which another here may have. */
function componentsIn(tree: unknown): string[] {
  const body = (tree as { body: Node[] }).body;
  if (body.some((s) => s.type === 'ExportDefaultDeclaration' && isUnnamed(s.declaration))) return [];
  const names = body.flatMap((s) => namesIn(isNode(s.declaration) ? s.declaration : s));
  return [...new Set(names)];
}

function tagsIn(tree: unknown): OpeningTag[] {
  const found: OpeningTag[] = [];
  for (const node of nodesOf(tree)) {
    const name = hostName(node);
    if (name && !isMarked(node)) found.push({ start: node.start, attributesAt: name.end });
  }
  return found.sort((a, b) => a.start - b.start);
}

export const jsx: Adapter = {
  files: /\.[jt]sx$/,
  read(code, file, parse): FileRead {
    const tree = parse(code, file.endsWith('.tsx') ? 'tsx' : 'jsx');
    return { tags: tagsIn(tree), components: componentsIn(tree) };
  },
  // In braces: in quotes, an `&` in a path would be read as a character reference.
  write: (name, value) => `${name}={${JSON.stringify(value)}}`,
  // React's alone: with another renderer it finds nothing of React's on the page, and says that it can't tell.
  inPage: 'inPage/react.js',
};
