// Fetching one file from the app for a published draft: only the address it is asked for, no redirect followed, no
// cookies sent, and no more of it than a copy may be.

import type { Want } from './appTypes.ts';

export interface AppResponse {
  /** The `Content-Type` the app answered with. */
  type: string | null;
  bytes: Uint8Array;
}

/** Why a file wasn't had; `down` when the app didn't answer at all, so the next asks aren't made. */
export interface AppRefusal {
  why: string;
  /** What it answered with, where it did. */
  status?: number;
  down?: true;
}

export type AppFetch = (url: string, want: Want) => Promise<AppResponse | AppRefusal>;

/** As long as a dev server is given to answer for one file. */
const PATIENCE = 5000;

/** What each kind of file is asked for as, which a dev server may answer for by what the request says it is for. */
const ACCEPT: Record<Want, string> = {
  css: 'text/css,*/*;q=0.1',
  image: 'image/*,*/*;q=0.8',
  asset: 'image/*,font/*,*/*;q=0.8',
};

const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;

/** The body, read as far as `max` bytes; null if there's more than that. */
export async function readUpTo(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > max) {
      await body.cancel().catch(() => {});
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const refusedConnection = (err: unknown): boolean => {
  const code = (err as { cause?: { code?: string } })?.cause?.code;
  return code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EHOSTUNREACH';
};

/** A fetcher of files from the app, each at most `max` bytes. It never throws. */
export function appFetcher(max: number): AppFetch {
  return async (url, want) => {
    try {
      const res = await fetch(url, {
        redirect: 'manual',
        credentials: 'omit',
        headers: { accept: ACCEPT[want] },
        signal: AbortSignal.timeout(PATIENCE),
      });
      if (res.status >= 300 && res.status < 400) return { why: 'the app sends it somewhere else', status: res.status };
      if (!res.ok) return { why: `the app answered ${res.status}`, status: res.status };
      const bytes = await readUpTo(res.body, max);
      if (!bytes) return { why: `it is over ${mb(max)}` };
      return { type: res.headers.get('content-type'), bytes };
    } catch (err) {
      if (refusedConnection(err)) return { why: 'the app didn’t answer', down: true };
      return { why: 'the app didn’t answer in time' };
    }
  };
}
