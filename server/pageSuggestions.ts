import { MAX_SUGGESTIONS, type PageSuggestion } from '../src/shared/pageSuggestions.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import { type RouteReport, routeReport } from './detect/routes.ts';
import type { AppFetch } from './publish/appFetch.ts';
import { sitemapPaths } from './sitemapPages.ts';

export interface SuggesterOptions {
  project: () => Promise<ProjectInfo>;
  /** Where the app is reached and what it's named, or null when it isn't a dev server on this machine (a deployed site, or none). */
  app: () => { live: URL; named: URL } | null;
  fetchApp: AppFetch;
}

/** Whether an answer is an XML document, which a dev server's fallback page for an unknown path is not. */
const isXml = (type: string | null) => !!type && /xml/i.test(type);

async function fromSitemap({ app, fetchApp }: SuggesterOptions): Promise<string[]> {
  const at = app();
  if (!at) return [];
  const got = await fetchApp(new URL('/sitemap.xml', at.live.origin).href, 'asset');
  if ('why' in got || !isXml(got.type)) return [];
  return sitemapPaths(new TextDecoder().decode(got.bytes), at.named.origin);
}

/** The pages the project itself names: its sitemap's, then those of its route files, each once. */
export function pageSuggester(o: SuggesterOptions): () => Promise<PageSuggestion[]> {
  return async () => {
    const [sitemap, root] = await Promise.all([fromSitemap(o), o.project().then((p) => p.root)]);
    const files = root ? ((await routeReport(root).catch(() => null))?.paths ?? []) : [];
    const seen = new Set(sitemap);
    const out: PageSuggestion[] = sitemap.map((path) => ({ path, from: 'sitemap' }));
    for (const path of files) if (!seen.has(path)) out.push({ path, from: 'files' });
    return out.slice(0, MAX_SUGGESTIONS);
  };
}

const NOTHING_READ: RouteReport = { paths: [], patterns: [], dynamic: false, read: false };

/** What the project's own route files and router say, for grouping a param route's addresses: no sitemap, no app. */
export const ownRoutes = (project: SuggesterOptions['project']) => async (): Promise<RouteReport> => {
  const { root } = await project();
  return (root && (await routeReport(root).catch(() => null))) || NOTHING_READ;
};

/**
 * Every page the project names, and whether that is the whole of them: its sitemap, route files and router together. A
 * sitemap adds pages it names and never proves one missing, since sitemaps are often partial (signed-in pages are left
 * out); only the route files or the router, when they were read, count as the whole. Routes with a param or a pattern
 * may match more than they list.
 */
export function routeKnowledge(o: SuggesterOptions): () => Promise<RouteReport> {
  return async () => {
    const [sitemap, root] = await Promise.all([fromSitemap(o), o.project().then((p) => p.root)]);
    const files = root ? await routeReport(root).catch(() => null) : null;
    const paths = [...new Set([...sitemap, ...(files?.paths ?? [])])];
    return { paths, patterns: files?.patterns ?? [], dynamic: files?.dynamic ?? false, read: files?.read ?? false };
  };
}
