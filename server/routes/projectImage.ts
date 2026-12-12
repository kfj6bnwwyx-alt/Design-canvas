import type http from 'node:http';
import path from 'node:path';
import { imageTypeOf, MAX_IMAGE, projectImagePath } from '../../src/shared/projectImage.ts';
import { json } from '../http.ts';
import { OwnFileTooLarge, readOwnBytes } from '../ownFile.ts';
import { api, at, type Handler, type Route } from './route.ts';

/** What an image is served with: it can't run, and can't be framed or sniffed into something that could. */
const SAFE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
  'cross-origin-resource-policy': 'same-origin',
};

/**
 * A page of the app on its own port is the same site as the canvas but not the same origin: it may not draw the
 * project's files, which a document may. Nothing says so but this header, which a browser always sends.
 */
const fromApp = (req: http.IncomingMessage) => req.headers['sec-fetch-site'] === 'same-site';

/** The file a request asks for, as the project's own relative path: null if it isn't one an image may be served from. */
function askedFor(url: string | undefined): string | null {
  const raw = new URL(url ?? '', 'http://x').searchParams.get('path');
  return raw === null ? null : projectImagePath(raw);
}

/**
 * `GET project-image?path=docs/shot.png`: an image file under the project, for a document that shows one. The path is
 * checked as the document's parser checks it (an image's extension, no `..`, no dot-folder but `.canvas`, no name that
 * says secret), then opened as the canvas opens its own files: no link on the way to it or at it, a plain file, and no
 * more than `MAX_IMAGE` bytes.
 */
function projectImage(root: string): Handler {
  return async (req, res) => {
    if (fromApp(req)) return json(res, { error: 'forbidden' }, 403);
    const asked = askedFor(req.url);
    if (!asked) return json(res, { error: 'That is not the path of an image in the project.' }, 400);
    try {
      const bytes = await readOwnBytes(root, path.join(root, ...asked.split('/')), MAX_IMAGE);
      if (!bytes) return json(res, { error: 'not found' }, 404);
      res.writeHead(200, { ...SAFE_HEADERS, 'content-type': imageTypeOf(asked), 'content-length': bytes.length });
      res.end(bytes);
    } catch (err) {
      if (err instanceof OwnFileTooLarge) return json(res, { error: 'That image is too large to show.' }, 413);
      return json(res, { error: 'The image could not be read.' }, 500);
    }
  };
}

/** The project's images, for the documents that show them. */
export function projectImageRoutes({ root }: { root: string }): Route[] {
  return [at(api('project-image'), projectImage(root), 'GET')];
}
