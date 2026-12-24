import { draftSlug } from '../../src/shared/drafts.ts';
import type { RoutePages } from '../detect/routes.ts';
import { judgeRoute, routeKey } from '../routeVerdict.ts';

interface KnownPagesOptions {
  /** The pages the board shows. */
  boardPages: () => string[];
  /** The pages the project's route files and router name. */
  routes: () => Promise<RoutePages>;
}

const REFUSED = (page: string) =>
  `${page} isn't a page the board shows, nor one the project's routes name. The app is a deployed site, and an address ` +
  'could carry what you have read to it, so from the board you can only load the pages it is known to have. Ask the ' +
  'user to add a screen of it.';

const NO_ROUTES: RoutePages = { paths: [], dynamic: false, read: false };

const withoutSlash = (page: string) => page.replace(/(.)\/$/, '$1');

/**
 * Why a run may not have a page of a deployed site loaded, or null when it may (SPEC.md, "Claude from the board"). A
 * run reads files without asking, and the address it asks a site for lands in that site's log, so it can't choose the
 * words in one: a page that only fits a route with a param is refused too.
 */
export const whyNotKnown =
  ({ boardPages, routes }: KnownPagesOptions) =>
  async (page: string): Promise<string | null> => {
    if (draftSlug(page)) return null;
    const shown = boardPages();
    if (shown.includes(page)) return null;
    // The routes are compared without a query or hash, which must not get through on the page's name.
    if (withoutSlash(page) !== routeKey(page)) return REFUSED(page);
    const verdict = judgeRoute(page, await routes().catch(() => NO_ROUTES), shown);
    return verdict.kind === 'known' ? null : REFUSED(page);
  };
