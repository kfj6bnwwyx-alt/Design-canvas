// Fetching the board's data, and what to say when it can't be shown. The only thing the viewer asks a server for.

import { type PublishedBoard, parsePublished } from '../model/publishedBoard.ts';
import { PUBLISHED_FILE } from '../shared/published.ts';

export type Loaded =
  | { status: 'ready'; board: PublishedBoard }
  // Nothing beside this page: the folder was moved or never published.
  | { status: 'missing' }
  // There is a file, but not a board this viewer can read.
  | { status: 'unreadable' };

type Fetch = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

/** The board beside the page. Relative, so it works from any sub-path of a host. */
export async function loadPublished(get: Fetch = fetch, url = `./${PUBLISHED_FILE}`): Promise<Loaded> {
  try {
    const res = await get(url, { cache: 'no-cache' });
    if (res.status === 404 || res.status === 410) return { status: 'missing' };
    if (!res.ok) return { status: 'unreadable' };
    const board = parsePublished(await res.json());
    return board ? { status: 'ready', board } : { status: 'unreadable' };
  } catch {
    // Offline, or not JSON: a host that answers every address with its home page ends up here.
    return { status: 'unreadable' };
  }
}

/** What each way of not having a board says, in plain words. */
export const NOT_SHOWN: Record<'loading' | 'missing' | 'unreadable', string> = {
  loading: 'Loading the board…',
  missing: 'There is no board here. This page needs a board.json beside it.',
  unreadable: 'This board could not be read. Its board.json is damaged, or was made by a newer canvas.',
};
