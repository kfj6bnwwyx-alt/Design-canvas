import type { IncomingMessage } from 'node:http';
import { isDocSlug, MAX_DOC, MAX_DOCS } from '../../src/shared/docs.ts';
import { isObject } from '../../src/shared/guards.ts';
import type { DocPlacements } from '../docPlacements.ts';
import type { DocFiles } from '../documents.ts';
import { BadRequest, json, readJson, refuse } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, type Handler, onBody, type Route } from './route.ts';

/** A whole document as JSON: every quote and line in it can take two bytes. */
const MAX_DOC_BODY = MAX_DOC * 2 + 1000;
/** A title's length in a rename, which used to be all the body could hold. */
const MAX_TITLE_BODY = 2000;
const DOC_PATH = api('docs/');

const RENAME = '/rename';

/** The slug a path names, or a 400: anything after `docs/` that isn't one, `..` and slashes included. */
function slugOf(url: string | undefined, after = ''): string {
  let slug = '';
  try {
    const rest = (url ?? '').split('?')[0].slice(DOC_PATH.length);
    slug = decodeURIComponent(after ? rest.slice(0, -after.length) : rest);
  } catch {}
  if (!isDocSlug(slug)) throw new BadRequest('That is not the name of a document.');
  return slug;
}

async function textFromBody(req: IncomingMessage): Promise<string> {
  const body = await readJson(req, MAX_DOC_BODY);
  if (!isObject(body) || typeof body.text !== 'string') throw new BadRequest('need text');
  if (body.text.length > MAX_DOC) throw new BadRequest('That document is too large to save.', 413);
  return body.text;
}

/**
 * One document: `GET` it, or `PUT` its whole text, which replaces it and never creates it: a 404 says it's been renamed
 * or removed, and making one is the `POST`. A tab that missed a rename would otherwise bring the old file back.
 */
function docRoute(docs: DocFiles): Handler {
  return async (req, res) => {
    try {
      const slug = slugOf(req.url);
      if (req.method === 'PUT') return json(res, await docs.replace(slug, await textFromBody(req)));
      if (req.method !== 'GET') return json(res, { error: 'method not allowed' }, 405);
      const doc = await docs.read(slug);
      return doc ? json(res, doc) : json(res, { error: 'not found' }, 404);
    } catch (err) {
      // A file the canvas can't use is a refusal; anything else is the server's own failing.
      if (err instanceof BadRequest) return refuse(res, err);
      return json(res, { error: (err as Error).message }, 500);
    }
  };
}

/** `POST docs/<slug>/rename` with `{ title, text? }`: the file named after the title, as `DocFiles.rename` does it. */
function renameRoute(docs: DocFiles): Handler {
  return async (req, res) => {
    try {
      const slug = slugOf(req.url, RENAME);
      const body = await readJson(req, MAX_DOC_BODY);
      if (!isObject(body) || typeof body.title !== 'string') throw new BadRequest('need title');
      if (body.title.length > MAX_TITLE_BODY) throw new BadRequest('That title is too long.');
      if (body.text !== undefined && typeof body.text !== 'string') throw new BadRequest('need text');
      return json(res, await docs.rename(slug, body.title, body.text));
    } catch (err) {
      if (err instanceof BadRequest) return refuse(res, err);
      return json(res, { error: (err as Error).message }, 500);
    }
  };
}

/**
 * `POST doc-cards/claim` with `{ ids }`: of the card requests named, the `won` ones are this tab's to place. Each is
 * won once, so two tabs told of the same new document make one card.
 */
function claimRoute(cards: DocPlacements): Handler {
  return onBody((body, res) => {
    const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string') : [];
    json(res, { won: cards.claim(ids.slice(0, MAX_DOCS)) });
  });
}

const isRename = (path: string) => path.startsWith(DOC_PATH) && path.endsWith(RENAME);

/** Documents in `.canvas/docs/`: the list, a new one, and each one. The `docs` event goes out from the store. */
export function documentRoutes(o: Pick<RouteOptions, 'docs' | 'claude'>): Route[] {
  return [
    at(
      api('docs'),
      (_req, res) =>
        o.docs.list().then(
          (docs) => json(res, { docs, omitted: o.docs.omitted }),
          (err: Error) => json(res, { error: err.message }, 500),
        ),
      'GET',
    ),
    at(
      api('docs'),
      async (req, res) => {
        try {
          const body = await readJson(req, MAX_DOC_BODY);
          const title = isObject(body) && typeof body.title === 'string' ? body.title : undefined;
          const text = isObject(body) && typeof body.text === 'string' ? body.text : undefined;
          const replaces = isObject(body) && isDocSlug(body.replaces) ? body.replaces : undefined;
          json(res, await o.docs.create(title, text, replaces));
        } catch (err) {
          if (err instanceof BadRequest) return refuse(res, err);
          json(res, { error: (err as Error).message }, 500);
        }
      },
      'POST',
    ),
    at(api('doc-cards/claim'), claimRoute(o.claude.docCards), 'POST'),
    { matches: (path, _url, method) => isRename(path) && method === 'POST', handle: renameRoute(o.docs) },
    { matches: (path) => path.startsWith(DOC_PATH) && !isRename(path), handle: docRoute(o.docs) },
  ];
}
