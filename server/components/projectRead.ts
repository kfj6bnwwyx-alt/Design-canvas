// The project's components: which file has which, who imports each, and which files are pages (SPEC.md "The component
// label"). Read from source as text within the source search's budget and by its walk, so packages, builds, hidden
// folders and links are left out as they are there. Only the project's own folder is read, and nothing is run.

import type { ComponentIndex, ComponentInfo, ImportedName } from '../../src/shared/components.ts';
import { importAliases } from '../detect/importAliases.ts';
import { BUDGET, type Budget, listSource, readAll } from '../direct/sourceSearch.ts';
import { decodeUtf8 } from '../utf8.ts';
import { type FileFacts, factsOf } from './fileFacts.ts';
import { ModuleGraph, type Target } from './moduleGraph.ts';
import { idOf, type ProjectPages, projectPages } from './projectPages.ts';
import { takesSheet } from './sheetGlobs.ts';
import { MAX_CODE } from './sourceCode.ts';

const CODE = /\.(tsx|jsx|ts|js|mjs|vue|svelte|astro)$/;
/** A test or a story uses a component to try it, which is no use of it. */
const TRIES = /\.(test|spec|stories|story)\.[^./]+$|(^|\/)(__tests__|__mocks__|e2e)\//;
/** What a file must have to use anything of another. */
const IMPORTS = /\b(?:from|import)\s?\(?\s?["'`]/;

/** The project as it was read: what is told of it, and what that was worked out from, for whoever needs more. */
export interface ProjectRead {
  index: ComponentIndex;
  graph: ModuleGraph;
  /** It ran out of time, not of anything the project will still be short of when it's read again. */
  hurried: boolean;
  /** The files that take every script in by a pattern, a sheet's too, so that a build would keep it. */
  takesSheet: string[];
}

interface Facts {
  files: Map<string, FileFacts>;
  complete: boolean;
  hurried: boolean;
  takesSheet: string[];
}

/** What is kept of each of the project's code files. */
async function readFacts(root: string, budget: Budget): Promise<Facts> {
  const until = Date.now() + budget.ms;
  const walk = await listSource(root, budget);
  const code = walk.files.filter((f) => f.base === root && CODE.test(f.rel) && !TRIES.test(f.rel));
  walk.files.splice(0, walk.files.length, ...code);
  // What was listed before the list was cut short is still read, so it stands.
  const cut = walk.incomplete;
  walk.incomplete = null;
  const files = new Map<string, FileFacts>();
  const taking: string[] = [];
  await readAll(walk, budget, ({ rel }, bytes) => {
    // A library put in the project whole uses none of its components, and may be read past.
    if (bytes.length > MAX_CODE) return IMPORTS.test(bytes.toString('latin1')) ? walk.missed('unread') : undefined;
    const text = decodeUtf8(bytes);
    if (text === null) return walk.missed('unread');
    files.set(rel, factsOf(rel, text));
    if (takesSheet(text)) taking.push(rel);
  });
  const complete = cut === null && walk.incomplete === null;
  return { files, complete, hurried: !complete && Date.now() >= until, takesSheet: taking.sort() };
}

/** The files that import each component, each once, never its own. */
function usesOf(graph: ModuleGraph): Map<string, Set<string>> {
  const uses = new Map<string, Set<string>>();
  const add = (user: string, target: Target | null) => {
    if (!target || 'space' in target || target.file === user) return;
    const id = idOf(target.file, target.component.name);
    uses.set(id, (uses.get(id) ?? new Set()).add(user));
  };
  const take = (user: string, facts: FileFacts, specifier: string, name: ImportedName) => {
    if (facts.handedOn.includes(name.local)) return;
    const target = graph.imported(user, specifier, name);
    if (!target || !('space' in target)) return add(user, target);
    for (const member of facts.members) {
      const [space, inside] = member.split('.');
      if (space === name.local) add(user, graph.exported(target.space, inside));
    }
  };
  for (const [user, facts] of graph.files) {
    for (const line of facts.imports.filter((l) => !l.passesOn)) {
      for (const name of line.names) take(user, facts, line.from, name);
    }
  }
  return uses;
}

/** Whether a component certainly goes around pages: no route shows it as one, and nothing uses it for anything else. */
function isLayout(pages: ProjectPages, id: string, uses: string[]): boolean {
  const placedBy = pages.layouts.get(id);
  return !!placedBy && !pages.components.has(id) && uses.every((user) => placedBy.has(user));
}

/** What a component is, by who shows it as a page and who uses it. */
function kindOf(pages: ProjectPages, id: string, uses: string[]): Pick<ComponentInfo, 'page' | 'maybePage' | 'layout'> {
  const shownBy = pages.components.get(id);
  const isBoth = !!shownBy && uses.some((user) => !shownBy.has(user));
  const page = !!shownBy && !isBoth && !pages.maybeComponents.has(id);
  const maybePage = !page && (!!shownBy || pages.maybeComponents.has(id));
  return { page, maybePage, ...(isLayout(pages, id, uses) && { layout: true }) };
}

const sorted = (all: Iterable<string>): string[] => [...all].sort();

/** The project's components, with the modules they were read from. */
export async function readProject(root: string, budget: Budget = BUDGET): Promise<ProjectRead> {
  const { files, complete, hurried, takesSheet } = await readFacts(root, budget);
  const graph = new ModuleGraph(root, files, await importAliases(root));
  const allUses = usesOf(graph);
  const pages = await projectPages(root, graph);
  const components: ComponentInfo[] = Array.from(files).flatMap(([file, facts]) =>
    facts.components.map(({ name, line, end }) => {
      const id = idOf(file, name);
      const uses = sorted(allUses.get(id) ?? []);
      return { id, name, file, line, end, ...kindOf(pages, id, uses), uses };
    }),
  );
  components.sort((a, b) => b.uses.length - a.uses.length || a.id.localeCompare(b.id));
  const maybePages = sorted(pages.maybeFiles).filter((file) => !pages.files.has(file));
  const routes = Object.fromEntries([...pages.routes].map(([file, addresses]) => [file, sorted(addresses)]));
  return {
    index: { components, pages: sorted(pages.files), maybePages, routes, complete },
    graph,
    hurried,
    takesSheet,
  };
}
