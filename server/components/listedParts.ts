// The list of components with the props of each, as `list_components` gives it. Only each component's own file is read.

import path from 'node:path';
import type { ListedComponent } from '../../src/shared/components.ts';
import { readOwnFile } from '../ownFile.ts';
import { listOf } from './listOf.ts';
import type { ProjectRead } from './projectRead.ts';
import { propsOf } from './propsOf.ts';
import { MAX_CODE } from './sourceCode.ts';

export interface ListedParts {
  components: { name: string; file: string; uses: number; parts: string[] }[];
  complete: boolean;
  more: number;
}

async function partsOf(root: string, { graph }: ProjectRead, one: ListedComponent): Promise<string[]> {
  const found = graph.files.get(one.file)?.components.find((c) => c.name === one.name);
  const text = found ? await readOwnFile(root, path.join(root, one.file), MAX_CODE).catch(() => null) : null;
  if (!found || text === null) return [];
  return propsOf(one.file, text, found).props.map(
    ({ name, kind, values }) => `${name} (${kind}${values ? `: ${values.join(', ')}` : ''})`,
  );
}

export async function listedParts(
  root: string,
  project: ProjectRead,
  query: string,
  most: number,
): Promise<ListedParts> {
  const { components, complete, more } = listOf(project.index);
  const wanted = query.trim().toLowerCase();
  const found = components
    .filter((c) => `${c.name}\n${c.file}`.toLowerCase().includes(wanted))
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
  const listed: ListedParts['components'] = [];
  for (const one of found.slice(0, most)) {
    listed.push({ name: one.name, file: one.file, uses: one.uses, parts: await partsOf(root, project, one) });
  }
  return { components: listed, complete, more: Math.max(0, found.length - most) + more };
}
