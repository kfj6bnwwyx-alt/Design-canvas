// Whether the app is answering a page with a server error (SPEC.md, "Last-seen snapshots"): the canvas counts the app
// as up when its port takes a connection, so a server answering every page with a 500 is "up", and a screen reloaded
// into that error mustn't have it kept over the page's good snapshot. The server asks the app for the page itself
// before keeping one. Only 500 and up count: it asks without the person's cookies, so a page that wants them may
// answer 401 or 404 here and be fine in the screen (the inspector reads the screen's own status for those).

import http from 'node:http';
import https from 'node:https';
import { connectionOf } from './appAddress.ts';

/** Long enough for a dev server's first build of a page. */
const WAIT = 5000;

/** The status `url` answers a request for a page with, or null with none in time. Only ever asked of this machine. */
function pageStatus(url: URL, timeout: number): Promise<number | null> {
  const agent = url.protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    const req = agent.request(
      { ...connectionOf(url), path: url.pathname + url.search, headers: { host: url.host, accept: 'text/html' } },
      (res) => {
        resolve(res.statusCode ?? null);
        res.destroy();
      },
    );
    req.setTimeout(timeout, () => req.destroy());
    req.once('error', () => resolve(null));
    req.end();
  });
}

/** Whether the app answers `url` with a server error now. No answer isn't one: whether the app is up is asked apart. */
export async function serverErrorAt(url: URL, timeout = WAIT): Promise<boolean> {
  const status = await pageStatus(url, timeout);
  return status !== null && status >= 500;
}

/** Whether the app at `app` answers its page `page` (a path and query) with a server error; never another origin. */
export function serverErrorOn(app: URL, page: string, timeout = WAIT): Promise<boolean> {
  const url = new URL(page, app);
  return url.origin === app.origin ? serverErrorAt(url, timeout) : Promise.resolve(false);
}
