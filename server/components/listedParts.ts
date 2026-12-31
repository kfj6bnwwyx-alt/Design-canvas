// The list of components with the props of each, as `list_components` gives it. Only each component's own file is read.
// What isn't all there is says so, as the panel does.

import path from 'node:path';
import { MAX_EACH, type SheetSource } from '../../src/shared/componentSheet.ts';
import type { ComponentInfo } from '../../src/shared/components.ts';
import { readOwnFile } from '../ownFile.ts';
import { ReadBudget } from '../readBudget.ts';
import { listable } from './listOf.ts';
import type { ProjectRead } from './projectRead.ts';
import { type Declaration, type Declared, propsOf } from './propsOf.ts';
import { MAX_CODE } from './sourceCode.ts';

export interface ListedPart {
  name: string;
  file: string;
  /** How many files use it, or `at least 3` where some couldn't be read. */
  uses: number | string;
  /** Null for one that couldn't be read, which isn't one with no props. */
  parts: string[] | null;
  /** It may have more than `parts`, or more to one of them. */
  partsUnread?: true;
}

export interface ListedParts {
  components: ListedPart[];
  complete: boolean;
  more: number;
}

const textOf = (root: string, file: string) => readOwnFile(root, path.join(root, file), MAX_CODE).catch(() => null);

async function declarationOf(
  root: string,
  { graph }: ProjectRead,
  one: ComponentInfo,
  budget: ReadBudget,
): Promise<Declaration | null> {
  const found = graph.files.get(one.file)?.components.find((c) => c.name === one.name);
  const text = found ? await textOf(root, one.file) : null;
  if (!found || text === null) return null;
  try {
    return propsOf(one.file, text, found, budget);
  } catch {
    // One that can't be read is said to be so, and takes no other down with it.
    return null;
  }
}

const partText = ({ name, kind, values }: Declared): string =>
  `${name} (${kind}${values ? `: ${values.join(', ')}` : ''})`;

/** What a sheet of one example of each is made from: the most used of the list's components, with what each takes. */
export async function sheetSources(root: string, project: ProjectRead): Promise<SheetSource[]> {
  const budget = new ReadBudget();
  const sources: SheetSource[] = [];
  for (const [i, one] of listable(project.index).entries()) {
    // Only as many as a sheet shows are read; the rest are only counted.
    const declared = i < MAX_EACH ? await declarationOf(root, project, one, budget) : null;
    sources.push({ id: one.id, name: one.name, parts: declared?.props ?? [], unread: declared?.unread !== false });
  }
  return sources;
}

export async function listedParts(
  root: string,
  project: ProjectRead,
  query: string,
  most: number,
): Promise<ListedParts> {
  const { complete } = project.index;
  const wanted = query.trim().toLowerCase();
  const found = listable(project.index)
    .filter((c) => `${c.name}\n${c.file}`.toLowerCase().includes(wanted))
    .sort((a, b) => b.uses.length - a.uses.length || a.name.localeCompare(b.name));
  const budget = new ReadBudget();
  const listed: ListedPart[] = [];
  for (const one of found.slice(0, most)) {
    const declared = await declarationOf(root, project, one, budget);
    listed.push({
      name: one.name,
      file: one.file,
      uses: complete ? one.uses.length : `at least ${one.uses.length}`,
      parts: declared?.props.map(partText) ?? null,
      ...(declared?.unread !== false && { partsUnread: true as const }),
    });
  }
  return { components: listed, complete, more: Math.max(0, found.length - most) };
}
