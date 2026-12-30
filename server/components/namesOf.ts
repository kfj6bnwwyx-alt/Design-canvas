// What a new component can't be called: every name the project has for one, and the files where it keeps them, which one
// more of that name would be written over (SPEC.md, "Make a component").

import path from 'node:path';
import type { ComponentNames } from '../../src/shared/components.ts';
import { listable } from './listOf.ts';
import type { ProjectRead } from './projectRead.ts';

const MAX_NAMES = 5000;

const folderOf = (file: string): string => path.posix.dirname(file);

/** The folder most of the components are in; the first of the most used where two have as many. */
function folderKept(files: string[]): string | null {
  const counts = new Map<string, number>();
  for (const file of files) counts.set(folderOf(file), (counts.get(folderOf(file)) ?? 0) + 1);
  return (
    [...counts].reduce<[string, number] | null>((most, at) => (most && most[1] >= at[1] ? most : at), null)?.[0] ?? null
  );
}

export function namesOf({ index, graph }: ProjectRead): ComponentNames {
  const folder = folderKept(listable(index).map((c) => c.file));
  const names = new Set(index.components.map((c) => c.name));
  for (const [file, facts] of graph.files) {
    for (const { name } of facts.inner) names.add(name);
    if (folderOf(file) === folder) names.add(path.posix.parse(file).name);
  }
  return {
    names: [...names].slice(0, MAX_NAMES),
    complete: index.complete && names.size <= MAX_NAMES,
    folder,
  };
}
