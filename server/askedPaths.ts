import type { IncomingHttpHeaders } from 'node:http';

// A draft is written without asking, and may load styles, fonts and pictures from the app. Where the app is a site on
// another machine, a path is something said to that site, so there a draft gets only what the site's own pages have
// loaded. The browser says who is asking (`Sec-Fetch-*`, which no page can set or take off).

/** How many paths are kept; the one asked for longest ago is forgotten first. */
export const MOST_PATHS = 4000;
const LONGEST = 2048;

/** What a page loads for its look, which is all a draft may load from the app (`draftCsp`). */
const LOOKS = new Set(['style', 'font', 'image']);
const PAGES = new Set(['document', 'iframe', 'frame']);

export class AskedPaths {
  private readonly paths = new Set<string>();

  add(path: string): void {
    if (path.length > LONGEST) return;
    this.paths.delete(path);
    this.paths.add(path);
    if (this.paths.size > MOST_PATHS) this.paths.delete(this.paths.values().next().value as string);
  }

  has(path: string): boolean {
    return this.paths.has(path);
  }
}

interface Request {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
}

interface Response {
  statusCode: number;
  once(event: 'finish', heard: () => void): unknown;
}

const pathOf = (req: Request) => (req.url ?? '/').split('?')[0];

/** A screen, a followed link or the browser taking a picture: a whole page being opened, not something loaded into one. */
const opensAPage = ({ headers }: Request) =>
  headers['sec-fetch-mode'] === 'navigate' && PAGES.has(String(headers['sec-fetch-dest']));

/** Keeps what a page of the site loads for its look, once the site has answered for it. */
function learn(req: Request, res: Response, asked: AskedPaths): void {
  if (req.method !== 'GET' || !LOOKS.has(String(req.headers['sec-fetch-dest']))) return;
  const path = pathOf(req);
  res.once('finish', () => {
    if (res.statusCode < 400) asked.add(path);
  });
}

/**
 * Whether a request at the app's port may go on to a site elsewhere. The site's own pages ask for what they like, and
 * pages are opened as before. Anything else (a draft's style, font or picture, or a caller that says nothing of itself)
 * only reads what those pages have loaded, without its query. Neither is told the address of what asked, which for a
 * draft holds a name of the run's choosing.
 */
export function passToSite(req: Request, res: Response, asked: AskedPaths): boolean {
  if (req.headers['sec-fetch-site'] === 'same-origin') {
    learn(req, res, asked);
    return true;
  }
  if (!opensAPage(req)) {
    const path = pathOf(req);
    if (req.method !== 'GET' || !asked.has(path)) return false;
    req.url = path;
  }
  delete req.headers.referer;
  return true;
}
