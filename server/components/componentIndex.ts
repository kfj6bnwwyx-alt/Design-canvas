// The project's components: which file has which, who imports each, and which files are pages (SPEC.md "The component
// label"). Read from source as text within the source search's budget and by its walk, so packages, builds, hidden
// folders and links are left out as they are there. Only the project's own folder is indexed, and nothing is run.

import path from 'node:path';
import type { ComponentIndex, ComponentInfo, ImportedName } from '../../src/shared/components.ts';
import { importAliases } from '../detect/importAliases.ts';
import { routeFilesOf } from '../detect/routes.ts';
import { BUDGET, type Budget, listSource, readAll } from '../direct/sourceSearch.ts';
import { readOwnFile } from '../ownFile.ts';
import { decodeUtf8 } from '../utf8.ts';
import { type FileFacts, factsOf } from './fileFacts.ts';
import { ModuleGraph, type Target } from './moduleGraph.ts';
import { entryScripts } from './pageFiles.ts';

const MAX_COMPONENTS = 500;
const CODE = /\.(tsx|jsx|ts|js|mjs|vue|svelte|astro)$/;
/** A test or a story uses a component to try it, which is no use of it. */
const TRIES = /\.(test|spec|stories|story)\.[^./]+$|(^|\/)(__tests__|__mocks__|e2e)\//;

const idOf = (file: string, name: string): string => `${file}#${name}`;

/** What is kept of each of the project's code files. */
async function readFacts(root: string, budget: Budget): Promise<{ files: Map<string, FileFacts>; complete: boolean }> {
  const walk = await listSource(root, budget);
  const code = walk.files.filter((f) => f.base === root && CODE.test(f.rel) && !TRIES.test(f.rel));
  walk.files.splice(0, walk.files.length, ...code);
  // What was listed before the list was cut short is still read, so it stands.
  const cut = walk.incomplete;
  walk.incomplete = null;
  const files = new Map<string, FileFacts>();
  await readAll(walk, budget, ({ rel }, bytes) => {
    const text = decodeUtf8(bytes);
    if (text === null) return walk.missed('unread');
    files.set(rel, factsOf(rel, text));
  });
  return { files, complete: cut === null && walk.incomplete === null };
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

interface Pages {
  files: Set<string>;
  /** Ids of the components that are a page themselves. */
  components: Set<string>;
}

function addPage(pages: Pages, target: Target | null): void {
  if (!target || 'space' in target) return;
  pages.files.add(target.file);
  pages.components.add(idOf(target.file, target.component.name));
}

/** What each router shows at an address. */
function routedPages(graph: ModuleGraph, pages: Pages): void {
  for (const [file, { routed }] of graph.files) {
    for (const name of routed.names) addPage(pages, graph.written(file, name));
    for (const specifier of routed.specifiers) {
      const to = graph.resolve(file, specifier);
      if (!to) continue;
      pages.files.add(to);
      addPage(pages, graph.exported(to, 'default'));
    }
  }
}

/** The files `index.html` loads, and the one component each renders when there is only one. */
async function entryPages(root: string, graph: ModuleGraph, pages: Pages): Promise<void> {
  const html = await readOwnFile(root, path.join(root, 'index.html')).catch(() => null);
  for (const script of html === null ? [] : entryScripts(html)) {
    const entry = graph.resolve('index.html', script.startsWith('/') ? script : `./${script}`);
    if (!entry) continue;
    pages.files.add(entry);
    const rendered = (graph.files.get(entry)?.rendered ?? []).flatMap((name) => graph.written(entry, name) ?? []);
    if (rendered.length === 1) addPage(pages, rendered[0]);
  }
}

async function pagesOf(root: string, graph: ModuleGraph): Promise<Pages> {
  const pages: Pages = { files: new Set(), components: new Set() };
  for (const file of await routeFilesOf(root)) {
    const facts = graph.files.get(file);
    if (!facts) continue;
    pages.files.add(file);
    for (const c of facts.components) pages.components.add(idOf(file, c.name));
  }
  routedPages(graph, pages);
  await entryPages(root, graph, pages);
  return pages;
}

export async function componentIndex(root: string, budget: Budget = BUDGET): Promise<ComponentIndex> {
  const { files, complete } = await readFacts(root, budget);
  const graph = new ModuleGraph(root, files, await importAliases(root));
  const uses = usesOf(graph);
  const pages = await pagesOf(root, graph);
  const components: ComponentInfo[] = Array.from(files).flatMap(([file, facts]) =>
    facts.components.map(({ name, line, end }) => {
      const id = idOf(file, name);
      return { id, name, file, line, end, page: pages.components.has(id), uses: [...(uses.get(id) ?? [])].sort() };
    }),
  );
  components.sort((a, b) => b.uses.length - a.uses.length || a.id.localeCompare(b.id));
  return { components: components.slice(0, MAX_COMPONENTS), pages: [...pages.files].sort(), complete };
}
