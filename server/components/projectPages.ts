// Which of the project's files and components are pages (SPEC.md "The component label"): what a route shows by itself,
// or what the app starts from. What may be one or a part is kept apart, since calling it either could be wrong.

import path from 'node:path';
import type { ImportLine } from '../../src/shared/components.ts';
import { routeFilesOf } from '../detect/routes.ts';
import { readOwnFile } from '../ownFile.ts';
import { goThrough } from '../readBudget.ts';
import type { ModuleGraph, Target } from './moduleGraph.ts';
import { entryScripts } from './pageFiles.ts';
import type { Named } from './routeValue.ts';

/** The longest `index.html` read for its scripts. */
const MAX_HTML = 512 * 1024;

export const idOf = (file: string, name: string): string => `${file}#${name}`;

export class ProjectPages {
  readonly files = new Set<string>();
  readonly maybeFiles = new Set<string>();
  /** The components that are pages, by id, with the files that show each as one. */
  readonly components = new Map<string, Set<string>>();
  readonly maybeComponents = new Set<string>();
  /** The components that certainly go around pages, by id, with the files that place each so. */
  readonly layouts = new Map<string, Set<string>>();
  readonly routes = new Map<string, Set<string>>();

  constructor(private readonly graph: ModuleGraph) {}

  /** A component is a page itself, shown by the file `by`. */
  add(target: Target | null, by: string, address?: string): void {
    if (!target || 'space' in target) return;
    this.files.add(target.file);
    const id = idOf(target.file, target.component.name);
    this.components.set(id, (this.components.get(id) ?? new Set()).add(by));
    if (address) this.addAddress(target.file, address);
  }

  addAddress(file: string, address: string): void {
    this.routes.set(file, (this.routes.get(file) ?? new Set()).add(address));
  }

  /** A file is a page, with the component it exports by default. */
  addFile(file: string, by: string, address?: string): void {
    this.files.add(file);
    this.add(this.graph.exported(file, 'default'), by);
    if (address) this.addAddress(file, address);
  }

  maybe(target: Target | null): void {
    if (!target || 'space' in target) return;
    this.maybeFiles.add(target.file);
    this.maybeComponents.add(idOf(target.file, target.component.name));
  }

  /** A component goes around pages, placed there by the file `by`. */
  goesAround(target: Target | null, by: string): void {
    if (!target || 'space' in target) return;
    const id = idOf(target.file, target.component.name);
    this.layouts.set(id, (this.layouts.get(id) ?? new Set()).add(by));
  }

  /** A file the framework itself puts around pages: by its default export, or one of the names given. */
  layoutFile(file: string, names: string[] = []): void {
    this.maybeFile(file);
    this.goesAround(this.graph.exported(file, 'default'), file);
    for (const name of names) this.goesAround(this.graph.exported(file, name), file);
  }

  /** Any component a file exports may be a page, as may what else is in it. */
  maybeFile(file: string): void {
    this.maybeFiles.add(file);
    for (const c of this.graph.files.get(file)?.components ?? []) this.maybeComponents.add(idOf(file, c.name));
  }
}

function filePages(files: Awaited<ReturnType<typeof routeFilesOf>>, graph: ModuleGraph, pages: ProjectPages): void {
  for (const { file, around, wraps, route } of files) {
    if (!graph.files.has(file)) continue;
    if (wraps) pages.layoutFile(file);
    else if (around) pages.maybeFile(file);
    else pages.addFile(file, file, route ?? undefined);
  }
}

/** What a routing file shows with something else, so that any of it may be the page. */
function maybeRouted(graph: ModuleGraph, pages: ProjectPages, file: string, { names, specifiers }: Named): void {
  for (const name of names) pages.maybe(graph.written(file, name));
  for (const specifier of specifiers) {
    const to = graph.resolve(file, specifier);
    if (to) pages.maybeFile(to);
  }
}

/** What a routing file places around pages: of a file it loads, only what it exports by default. */
function layoutRouted(graph: ModuleGraph, pages: ProjectPages, file: string, { names, specifiers }: Named): void {
  for (const name of names) pages.goesAround(graph.written(file, name), file);
  for (const specifier of specifiers) {
    const to = graph.resolve(file, specifier);
    if (to) pages.goesAround(graph.exported(to, 'default'), file);
  }
}

/** What a routing file names in a way that isn't read may be anything it has at hand. */
function maybeImported(graph: ModuleGraph, pages: ProjectPages, file: string, imports: ImportLine[]): void {
  for (const line of imports) for (const name of line.names) pages.maybe(graph.imported(file, line.from, name));
}

/** What each router shows at an address. */
function routedPages(graph: ModuleGraph, pages: ProjectPages): void {
  for (const [file, { routed, imports }] of graph.files) {
    for (const name of routed.names) pages.add(graph.written(file, name), file, routed.addresses?.[name]);
    for (const specifier of routed.specifiers) {
      const to = graph.resolve(file, specifier);
      if (to) pages.addFile(to, file, routed.addresses?.[specifier]);
    }
    if (routed.maybe) maybeRouted(graph, pages, file, routed.maybe);
    if (routed.around) layoutRouted(graph, pages, file, routed.around);
    if (routed.unread) maybeImported(graph, pages, file, imports);
  }
}

/** A framework's `app/routes/` read by its own rules, with what is round them all. */
function folderPages(graph: ModuleGraph, pages: ProjectPages): void {
  for (const [file, facts] of graph.files) {
    const isRoutes = facts.byFolder || facts.imports.some((l) => l.from === '@react-router/dev/routes');
    if (!isRoutes) continue;
    const dir = path.posix.dirname(file);
    for (const other of graph.files.keys()) {
      const rel = path.posix.relative(dir, other);
      // React Router wraps every route in what `root` exports by default, and in its `Layout`.
      if (/^root\.\w+$/.test(rel)) pages.layoutFile(other, ['Layout']);
      else if (facts.byFolder && rel.startsWith('routes/')) pages.maybeFile(other);
    }
  }
}

/** What an entry puts on the page: a page when it is the one component there, and else any of them may be. */
function shownBy(graph: ModuleGraph, pages: ProjectPages, entry: string, certain: boolean): void {
  const rendered = (graph.files.get(entry)?.rendered ?? []).flatMap((name) => graph.written(entry, name) ?? []);
  if (certain && rendered.length === 1) pages.add(rendered[0], entry);
  else for (const target of rendered) pages.maybe(target);
}

/** The files `index.html` loads. Any other that puts something on the page is an entry too, or shows a pop-up. */
async function entryPages(root: string, graph: ModuleGraph, pages: ProjectPages): Promise<void> {
  const html = await readOwnFile(root, path.join(root, 'index.html'), MAX_HTML).catch(() => null);
  const entries = (html === null ? [] : goThrough('index.html', 'scripts', html, entryScripts, [])).flatMap(
    (script) => graph.resolve('index.html', script.startsWith('/') ? script : `./${script}`) ?? [],
  );
  for (const entry of entries) {
    pages.files.add(entry);
    shownBy(graph, pages, entry, true);
  }
  for (const [file, { mounts }] of graph.files) {
    if (!mounts || entries.includes(file)) continue;
    pages.maybeFiles.add(file);
    shownBy(graph, pages, file, false);
  }
}

export async function projectPages(root: string, graph: ModuleGraph): Promise<ProjectPages> {
  const pages = new ProjectPages(graph);
  filePages(await routeFilesOf(root), graph, pages);
  routedPages(graph, pages);
  folderPages(graph, pages);
  await entryPages(root, graph, pages);
  return pages;
}
