// Which pages a change to the project's code can show in, where that is certain: the project's pages load each module by
// itself and the server names the files that changed (server/detect/unbundled.ts), and each page's inspector has listed
// the modules it loaded (inspector/pageModules.ts). A changed file that some page is seen to have loaded as a module of
// its own had no part in a page whose list lacks it. Anything else may show anywhere: a stylesheet (one brings in
// others), a file no page loaded (a config, a new one, the server's), a page that gave no list. One for the page.

import { pageKey } from '../shared/paths.ts';

const MODULE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;

export class PageModules {
  /** By page: every module any screen of it was seen to load, or null once one couldn't say. */
  private readonly byPage = new Map<string, Set<string> | null>();
  private readonly seen = new Set<string>();

  /** A screen's page said which modules it has loaded so far. */
  note(page: string | null, modules: readonly string[] | null): void {
    if (page === null) return;
    const key = pageKey(page);
    if (!modules) {
      this.byPage.set(key, null);
      return;
    }
    for (const m of modules) this.seen.add(m);
    const had = this.byPage.get(key);
    if (had === null) return;
    this.byPage.set(key, new Set([...(had ?? []), ...modules]));
  }

  /** Whether a change to `files` (paths in the project; undefined when they aren't known) may show in `page`. */
  mayShow(files: readonly string[] | undefined, page: string): boolean {
    const loaded = this.byPage.get(pageKey(page));
    if (!files || !loaded) return true;
    return files.some((file) => !MODULE.test(file) || !this.seen.has(`/${file}`) || loaded.has(`/${file}`));
  }
}

/** The shell's own. */
export const pageModules = new PageModules();
