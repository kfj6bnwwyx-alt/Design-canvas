import { hop } from './pageFetch.ts';
import { readUpTo } from './publish/appFetch.ts';
import { cssRefs, MAX_CSS_READ } from './publish/cssRefs.ts';

// What the stylesheets of a page of a site name (web fonts, background pictures, further stylesheets), so that a draft
// made of the page may load those too (namedPaths.ts). The canvas asks the site for each sheet itself: a plain GET with
// a review's bypass header, no cookies and no query, redirects followed only on the site. Anything that fails is left
// out.

/** The most stylesheets read for one page. */
export const MOST_SHEETS = 12;
/** How many imports down from the page's own stylesheets are read. */
export const MOST_DEEP = 3;
const MAX_HOPS = 5;
const PATIENCE = 4000;

export interface SheetOptions {
  headers?: Record<string, string>;
  /** How long for all of them. */
  patience?: number;
}

interface Asking {
  headers: Record<string, string>;
  signal: AbortSignal;
}

/** A sheet as it answered: where it ended up (and the ways there), and its text. */
interface Sheet {
  at: URL;
  way: string[];
  css: string;
}

const bare = (url: URL) => new URL(url.pathname, url);

async function textOf(res: Response): Promise<string | null> {
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/css')) {
    await res.body?.cancel();
    return null;
  }
  const bytes = await readUpTo(res.body, MAX_CSS_READ);
  return bytes && new TextDecoder().decode(bytes);
}

async function readSheet(start: URL, asking: Asking): Promise<Sheet | null> {
  let at = start;
  const way: string[] = [];
  try {
    for (let hops = 0; hops <= MAX_HOPS; hops++) {
      const res = await fetch(at, { redirect: 'manual', ...asking });
      if (res.status < 300 || res.status >= 400) {
        const css = await textOf(res);
        return css === null ? null : { at, way, css };
      }
      await res.body?.cancel();
      const next = hop(at, res.headers.get('location'), start);
      if ('error' in next) return null;
      at = bare(next);
      way.push(at.pathname);
    }
    return null;
  } catch {
    return null;
  }
}

/** The addresses a sheet names on its own origin, and which of them are stylesheets. */
function namedBy({ at, css }: Sheet): { paths: string[]; imports: URL[] } {
  const paths: string[] = [];
  const imports: URL[] = [];
  for (const ref of cssRefs(css)) {
    const url = URL.parse(ref.value, at);
    if (url?.origin !== at.origin) continue;
    paths.push(url.pathname);
    if (ref.kind === 'import') imports.push(url);
  }
  return { paths, imports };
}

/** The sheets of `from` not yet read, as many as there is room for. */
function unread(from: URL[], read: Set<string>): URL[] {
  const next: URL[] = [];
  for (const url of from) {
    if (read.size >= MOST_SHEETS) break;
    if (read.has(url.pathname)) continue;
    read.add(url.pathname);
    next.push(bare(url));
  }
  return next;
}

/** The paths that `page`'s stylesheets (`sheets`) and what they import name on its origin, without queries. */
export async function sheetPaths(
  page: URL,
  sheets: URL[],
  { headers, patience = PATIENCE }: SheetOptions = {},
): Promise<string[]> {
  const asking: Asking = { headers: { accept: 'text/css', ...headers }, signal: AbortSignal.timeout(patience) };
  const read = new Set<string>();
  const found: string[] = [];
  let level = unread(
    sheets.filter((url) => url.origin === page.origin),
    read,
  );
  for (let deep = 0; level.length > 0 && deep <= MOST_DEEP; deep++) {
    const answered = await Promise.all(level.map((url) => readSheet(url, asking)));
    const named = answered.flatMap((sheet) => (sheet ? [{ ...namedBy(sheet), way: sheet.way }] : []));
    found.push(...named.flatMap((n) => [...n.way, ...n.paths]));
    level = unread(
      named.flatMap((n) => n.imports),
      read,
    );
  }
  return found;
}
