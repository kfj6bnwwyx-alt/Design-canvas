import type { RouteReport } from '../detect/routes.ts';
import { judgeRoute } from '../routeVerdict.ts';

/** A slash at the end or not is the commonest wrong guess at a path, and one the app can answer for. */
const otherSlash = (page: string) => {
  const [path, rest = ''] = page.split(/(?=[?#])/, 2);
  if (path === '/') return null;
  return `${path.endsWith('/') ? path.slice(0, -1) : `${path}/`}${rest}`;
};

/** What to say when the app answers every path, so that it serving a page proves nothing about the page. */
export const catchAllNote = (about: string) =>
  `This app answers every path, so it can't be told whether ${about}. Check with screenshot_page.`;

/**
 * The warning for pages just added to an app that answers every path, or nothing: none for a page the project's routes
 * name, since there the app serving it and the route agree. Where they don't, could only match by a param, or couldn't
 * be read, it's still unsure.
 */
export async function catchAllWarning(
  pages: string[],
  catchAll: () => Promise<boolean>,
  routes?: () => Promise<RouteReport>,
): Promise<string | undefined> {
  if (!pages.length || !(await catchAll())) return undefined;
  const report = await routes?.();
  const doubtful = report ? pages.filter((p) => judgeRoute(p, report).kind !== 'known') : pages;
  const unique = [...new Set(doubtful)];
  if (!unique.length) return undefined;
  return catchAllNote(`${unique.join(', ')} ${unique.length === 1 ? 'exists' : 'exist'}`);
}

/** Why a page can't be shown, with what to do about it, or null when the app serves it. */
export async function whyPageMissing(page: string, exists: (page: string) => Promise<boolean>): Promise<string | null> {
  if (await exists(page)) return null;
  const other = otherSlash(page);
  if (other && (await exists(other))) return `The app doesn't serve ${page}, but it does serve ${other}. Use that.`;
  return (
    `The app doesn't serve ${page}, so its screen would be empty. Check the path in the app's router or files, and ` +
    "that its dev server is up. Build the page first, use draft_screen if it's only an idea, or pass allow_missing " +
    'if the user wants a screen waiting for it.'
  );
}
