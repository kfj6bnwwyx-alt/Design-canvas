// Whether the app the canvas shows is this project's own dev server (SPEC.md "The component sheet"): a page written in
// the project's folder is only there to open where Vite serves that folder. Asked of the app itself, since any server
// on this machine may be the target.

import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import type { AppFetch } from '../publish/appFetch.ts';

/** Why the app wouldn't serve a page of the project; `again` where it couldn't be asked. */
export interface NotServed {
  why: string;
  again?: true;
}

const MAX_PACKAGE = 256 * 1024;
const ANOTHER =
  'The app the canvas shows isn’t this project’s own Vite dev server, so it wouldn’t serve a page written here.';

const same = (a: Uint8Array, b: string): boolean => new TextDecoder().decode(a) === b;

/**
 * Null where the app is Vite serving `root` under `base`: it has Vite's client, its `package.json` is the project's,
 * and it may give the file at that very place, which a copy of the project served from elsewhere may not.
 */
export async function whyNotServed(
  root: string,
  base: string,
  origin: string,
  fetchApp: AppFetch,
): Promise<NotServed | null> {
  const file = path.join(root, 'package.json');
  const own = await readProjectFile(file, MAX_PACKAGE).catch(() => null);
  if (own === null) return { why: ANOTHER };
  const at = file.split(path.sep).filter(Boolean).map(encodeURIComponent).join('/');
  const asked = ['@vite/client', 'package.json', `@fs/${at}`].map((name) => `${origin}${base}${name}`);
  const [client, its, there] = await Promise.all(asked.map((url) => fetchApp(url, 'asset')));
  const failed = [client, its, there].find((got) => 'why' in got && got.status === undefined);
  if (failed && 'why' in failed) {
    return { why: `The canvas couldn’t ask the app whether it would serve a sheet: ${failed.why}.`, again: true };
  }
  if ('why' in client || 'why' in its || 'why' in there) return { why: ANOTHER };
  const isVite = /javascript/.test(client.type ?? '');
  return isVite && same(its.bytes, own) && same(there.bytes, own) ? null : { why: ANOTHER };
}
