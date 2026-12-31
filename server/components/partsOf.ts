// What one component is made of, for its page in the Components view (SPEC.md "The Components view"): its props, the
// values the places that use it really write, its description and tokens. Only the files the index says use it are
// read, within a budget, and never run. An id is looked up in the index and is never used as a path.

import path from 'node:path';
import type { ComponentDetail, ComponentInfo, Part } from '../../src/shared/components.ts';
import { readOwnFile } from '../ownFile.ts';
import { ReadBudget } from '../readBudget.ts';
import { aboutOf } from './aboutOf.ts';
import { countableIn } from './countable.ts';
import type { ProjectRead } from './projectRead.ts';
import { type Declared, propsIn } from './propsOf.ts';
import { MAX_CODE, SourceCode } from './sourceCode.ts';
import { type Use, usesIn } from './usesOf.ts';

/** The most using files read for one page. */
const MAX_USERS = 300;
const MAX_VALUES = 20;
const MAX_TOKENS = 50;
const TOKEN = /(?:var\(\s*|-\()(--[\w-]{1,100})/g;

const textOf = (root: string, file: string) => readOwnFile(root, path.join(root, file), MAX_CODE).catch(() => null);

/** The values one prop is given across the uses. */
function tallied(name: string, uses: Use[]): Pick<Part, 'used' | 'inCode' | 'unset'> {
  const counts = new Map<string, number>();
  let inCode = 0;
  let unset = 0;
  for (const { values, spread } of uses) {
    const value = Object.hasOwn(values, name) ? values[name] : spread ? null : undefined;
    if (value === undefined) unset++;
    else if (value === null) inCode++;
    else counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const used = [...counts].map(([value, count]) => ({ value, count }));
  used.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return { used: used.slice(0, MAX_VALUES), inCode, unset };
}

const partsFrom = (props: Declared[], uses: Use[]): Part[] => props.map((p) => ({ ...p, ...tallied(p.name, uses) }));

interface Used {
  uses: Use[];
  usedIn: ComponentDetail['usedIn'];
  partial: boolean;
}

/** Every use of a component in the files that import it. */
async function usedBy(
  root: string,
  { index, graph }: ProjectRead,
  one: ComponentInfo,
  budget: ReadBudget,
): Promise<Used> {
  const found: Used = { uses: [], usedIn: [], partial: !index.complete || one.uses.length > MAX_USERS };
  for (const user of one.uses.slice(0, MAX_USERS)) {
    const text = budget.file(0) ? await textOf(root, user) : null;
    const isOne = (written: string) => {
      const target = graph.written(user, written);
      return target?.file === one.file && target.component.name === one.name;
    };
    const read = text === null ? null : usesIn(user, text, isOne, budget);
    found.partial ||= read === null || read.partial;
    found.uses.push(...(read?.uses ?? []));
    const route = index.pages.includes(user) ? index.routes[user]?.[0] : undefined;
    found.usedIn.push({ file: user, count: read?.uses.length ?? 0, ...(route && { route }) });
  }
  return found;
}

/** The tokens a component names: its file's, or only its own lines' where the file has others. */
function tokensIn(text: string, { graph }: ProjectRead, one: ComponentInfo): string[] {
  const alone = (graph.files.get(one.file)?.components.length ?? 0) < 2;
  const own = alone
    ? text
    : text
        .split('\n')
        .slice(one.line - 1, one.end)
        .join('\n');
  return [...new Set(Array.from(own.matchAll(TOKEN), (m) => m[1]))].slice(0, MAX_TOKENS);
}

export async function detailOf(root: string, project: ProjectRead, id: string): Promise<ComponentDetail | null> {
  const one = project.index.components.find((c) => c.id === id);
  const found = one && project.graph.files.get(one.file)?.components.find((c) => c.name === one.name);
  const text = one && (await textOf(root, one.file));
  if (!one || !found || text === null || text === undefined) return null;
  const budget = new ReadBudget();
  budget.file(text.length);
  const source = new SourceCode(text);
  const { props, unread } = propsIn(one.file, source, found, budget);
  budget.file(text.length);
  const countable = countableIn(one.file, source, found, budget);
  const { uses, usedIn, partial } = await usedBy(root, project, one, budget);
  return {
    ...one,
    about: aboutOf(text, one.line),
    parts: partsFrom(props, uses),
    unread,
    partial,
    countable,
    tokens: tokensIn(text, project, one),
    usedIn,
  };
}
