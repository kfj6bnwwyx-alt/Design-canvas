// The key this browser acts with (server/pageKeys.ts). It is in the storage of the canvas's own origin, which is one
// port's: a screen, a draft, a snapshot and a published page are each on another. So every tab has it, and one opened
// after a crash or a restart of the browser. A canvas started again knows none of the old keys, and gives another.

import { useSyncExternalStore } from 'react';
import { isObject, str } from '../shared/guards.ts';
import { NEEDS_PAGE_KEY, PAGE_KEY, PASS_HASH } from '../shared/pageKey.ts';

const API = '/__canvas/api/page-key';
const kept = () => `canvas:page-key:${location.port}`;

/** For a browser that keeps nothing: this page's own, for as long as it's open. */
let inMemory: string | null = null;
let asking: Promise<string | null> | null = null;
/** Why what this page last asked aloud to be done was refused for want of a key, or null. */
let refused: string | null = null;
const listeners = new Set<() => void>();

function setRefused(why: string | null) {
  if (refused === why) return;
  refused = why;
  for (const tell of listeners) tell();
}

function keptKey(): string | null {
  try {
    return localStorage.getItem(kept()) ?? inMemory;
  } catch {
    return inMemory;
  }
}

function keep(key: string) {
  inMemory = key;
  try {
    localStorage.setItem(kept(), key);
  } catch {
    // It's in memory, for this page alone.
  }
}

/** Forget a key the canvas doesn't know, unless another tab has put a new one there since. */
function drop(key: string) {
  if (inMemory === key) inMemory = null;
  try {
    if (localStorage.getItem(kept()) === key) localStorage.removeItem(kept());
  } catch {
    // Nothing is there.
  }
}

/** The pass of the link this page was opened with, taken out of its address. */
function takePass(): string | undefined {
  if (!location.hash.startsWith(PASS_HASH)) return undefined;
  const pass = location.hash.slice(PASS_HASH.length);
  history.replaceState(history.state, '', location.pathname + location.search);
  return pass;
}

/** The key the canvas gives this browser, the one it has if that is still good: none while an agent works. */
async function fromServer(): Promise<string | null> {
  const key = keptKey();
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, pass: takePass() }),
    });
    const said: unknown = await res.json();
    if (res.ok && isObject(said) && str(said.key)) {
      keep(said.key);
      return said.key;
    }
    if (key && res.status === 403) drop(key);
  } catch {
    // The canvas didn't answer, which what is about to be asked of it will say.
  }
  return null;
}

function askForKey(): Promise<string | null> {
  asking ??= fromServer().finally(() => {
    asking = null;
  });
  return asking;
}

const keyNow = async (): Promise<string | null> =>
  location.hash.startsWith(PASS_HASH) ? askForKey() : (keptKey() ?? askForKey());

const wanted = (res: Response) => res.status === 403 && res.headers.has(NEEDS_PAGE_KEY);

/**
 * A request that acts for the person, with this browser's key: once more with a new one if the canvas doesn't know it. A
 * refusal says why in its `error`, for the caller to show where the person is looking.
 */
export async function acting(url: string, init: RequestInit): Promise<Response> {
  const send = (key: string | null) =>
    fetch(url, { ...init, headers: { ...init.headers, ...(key && { [PAGE_KEY]: key }) } });
  const key = await keyNow();
  let res = await send(key);
  if (key && wanted(res)) {
    drop(key);
    res = await send(await keyNow());
  }
  if (!wanted(res)) setRefused(null);
  return res;
}

async function whyRefused(res: Response): Promise<string> {
  const said: unknown = await res
    .clone()
    .json()
    .catch(() => null);
  return isObject(said) && str(said.error) ? said.error : 'The canvas refused that.';
}

/** The same, for a caller with nowhere to say why it was refused: a notice over the board does (`PageKeyNotice`). */
export async function actingAloud(url: string, init: RequestInit): Promise<Response> {
  const res = await acting(url, init);
  setRefused(wanted(res) ? await whyRefused(res) : null);
  return res;
}

/** Get this browser's key as a page opens, or have the one it kept looked at, before an agent is asked for anything. */
export function startPageKey(): void {
  void askForKey();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};

/** Whether what this page last asked aloud to be done was refused for want of a key. */
export const isPageRefused = (): boolean => refused !== null;

/** What to say while this page can't act, or null. */
export function usePageKeyNotice(): { text: string; dismiss: () => void } | null {
  const text = useSyncExternalStore(subscribe, () => refused);
  return text === null ? null : { text, dismiss: () => setRefused(null) };
}
