// The modules a page has loaded, for the board to tell which resting screens a change to the project's code can show in
// (shell/pageModules.ts). A dev server that serves each module by itself (Vite) lets the browser list them all, by their
// paths from the project's root. Told only where the list is sure to be whole; else null, once a list had been told:
// a page whose modules a worker or a frame of its own loads too, or one that had loaded more than the browser keeps
// before this began to listen.

import { MAX_MODULE_PATH, MAX_MODULES } from '../shared/moduleList.ts';
import { openRootsIn } from './openRoots.ts';

/** What Vite puts in every page it serves. */
const VITE = '/@vite/client';
/** How many entries a browser keeps before anyone listens. */
const KEPT_BY_BROWSER = 250;
/** How long the list must have stood still to be told, in ms: a page loads its modules in a burst. */
const SETTLE = 500;

type Entry = Pick<PerformanceResourceTiming, 'initiatorType' | 'name'>;

/** The modules so far, as the browser's entries come. Nothing of the page's is wrapped. */
export class ModuleList {
  private readonly paths = new Set<string>();
  private whole = true;

  constructor(private readonly origin: string) {}

  /** Whether the list grew, or stopped being whole. */
  add(entries: readonly Entry[]): boolean {
    const before = this.paths.size;
    const wasWhole = this.whole;
    for (const e of entries) this.addOne(e);
    return this.paths.size !== before || this.whole !== wasWhole;
  }

  /** There is something the entries don't say. */
  lose(): void {
    this.whole = false;
  }

  get list(): string[] | null {
    return this.whole && this.paths.has(VITE) ? [...this.paths] : null;
  }

  private addOne({ name, initiatorType }: Entry): void {
    let url: URL;
    try {
      url = new URL(name);
    } catch {
      return;
    }
    if (url.origin !== this.origin) return;
    // What a worker or a frame loads isn't in this page's entries.
    if (initiatorType === 'iframe' || /worker/.test(url.search)) this.whole = false;
    if (this.paths.size >= MAX_MODULES || url.pathname.length > MAX_MODULE_PATH) this.whole = false;
    else this.paths.add(decoded(url.pathname));
  }
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

const hasFrame = (doc: Document): boolean =>
  !!doc.querySelector('iframe') || openRootsIn(doc).some((root) => root.querySelector('iframe'));

/** Tells the page's modules through `tell` as they settle. Null is told only after a list. */
export function reportModules(tell: (modules: string[] | null) => void): void {
  if (typeof PerformanceObserver !== 'function') return;
  const modules = new ModuleList(location.origin);
  if (performance.getEntriesByType('resource').length >= KEPT_BY_BROWSER) modules.lose();
  let told = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const say = () => {
    if (hasFrame(document)) modules.lose();
    const { list } = modules;
    if (!list && !told) return;
    told = list !== null;
    tell(list);
  };
  const observer = new PerformanceObserver((seen) => {
    if (!modules.add(seen.getEntries() as PerformanceResourceTiming[])) return;
    clearTimeout(timer);
    timer = setTimeout(say, SETTLE);
  });
  observer.observe({ type: 'resource', buffered: true });
}
