// The key this page acts with (server/pageKeys.ts). It is held here, in memory. What is put in the tab's own storage as
// the page goes is a pass, good once and for a minute, for the page a reload brings.

import { useSyncExternalStore } from 'react';
import { isObject, str } from '../shared/guards.ts';
import { NEEDS_PAGE_KEY, NO_PAGE_KEY, PAGE_KEY, PASS_HASH, type PageGrant } from '../shared/pageKey.ts';

const API = '/__canvas/api/page-key';
const KEPT = 'canvas:page-pass';
const TABS = 'canvas:page-key';
/** How long another tab has to answer. */
const TABS_MS = 400;

let grant: Partial<PageGrant> = {};
let asking: Promise<string | null> | null = null;
let refused = false;
const listeners = new Set<() => void>();

function setRefused(now: boolean) {
  if (refused === now) return;
  refused = now;
  for (const tell of listeners) tell();
}

const post = (path: string, body: unknown, keepalive = false) =>
  fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    keepalive,
  });

const wanted = (res: Response) => res.status === 403 && res.headers.has(NEEDS_PAGE_KEY);

/** The pass this page was opened with, taken so that nothing finds it later: from the terminal's link, or a reload. */
function takePass(): string | undefined {
  if (location.hash.startsWith(PASS_HASH)) {
    const pass = location.hash.slice(PASS_HASH.length);
    history.replaceState(history.state, '', location.pathname + location.search);
    return pass;
  }
  try {
    const pass = sessionStorage.getItem(KEPT) ?? undefined;
    sessionStorage.removeItem(KEPT);
    return pass;
  } catch {
    return undefined;
  }
}

/** A key from the server: none while an agent works, unless this page has a pass. */
async function fromServer(): Promise<string | null> {
  try {
    const res = await post('', { pass: takePass() });
    const said: unknown = res.ok ? await res.json() : null;
    if (!isObject(said) || !str(said.key) || !str(said.pass)) return null;
    grant = { key: said.key, pass: said.pass };
    return said.key;
  } catch {
    return null;
  }
}

/** The key another tab of this browser has: they are all the same person's page. */
function fromTabs(): Promise<string | null> {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(null);
  const tabs = new BroadcastChannel(TABS);
  return new Promise((resolve) => {
    const done = (key: string | null) => {
      clearTimeout(timer);
      tabs.close();
      if (key) grant = { key };
      resolve(key);
    };
    const timer = setTimeout(done, TABS_MS, null);
    tabs.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (isObject(data) && str(data.key)) done(data.key);
    };
    tabs.postMessage({ wants: true });
  });
}

function keyNow(): Promise<string | null> {
  if (grant.key) return Promise.resolve(grant.key);
  asking ??= fromServer()
    .then((key) => key ?? fromTabs())
    .finally(() => {
      asking = null;
    });
  return asking;
}

/**
 * A request that acts for the person, with this page's key: once more with a new one if the server doesn't know it. A
 * refusal says why in its `error`, for the caller to show where the person is looking.
 */
export async function acting(url: string, init: RequestInit): Promise<Response> {
  const send = async () => {
    const key = await keyNow();
    return fetch(url, { ...init, headers: { ...init.headers, ...(key && { [PAGE_KEY]: key }) } });
  };
  let res = await send();
  if (wanted(res)) {
    grant = {};
    res = await send();
  }
  if (!wanted(res)) setRefused(false);
  return res;
}

/** The same, for a caller with nowhere to say why it was refused: a notice over the board does (`PageKeyNotice`). */
export async function actingAloud(url: string, init: RequestInit): Promise<Response> {
  const res = await acting(url, init);
  setRefused(wanted(res));
  return res;
}

function leave() {
  const { pass } = grant;
  if (!pass) return;
  try {
    sessionStorage.setItem(KEPT, pass);
  } catch {
    return;
  }
  void post('/leaving', { pass }, true).catch(() => {});
}

/** Get this page's key as it opens, before an agent is asked for anything, and answer the other tabs that have none. */
export function startPageKey(): void {
  void keyNow();
  window.addEventListener('pagehide', leave);
  // A page the browser kept and shows again has its key still, so the pass isn't left lying.
  window.addEventListener('pageshow', () => {
    try {
      if (grant.key) sessionStorage.removeItem(KEPT);
    } catch {
      // Nothing was put there either.
    }
  });
  if (typeof BroadcastChannel === 'undefined') return;
  new BroadcastChannel(TABS).onmessage = ({ data, target }: MessageEvent<unknown>) => {
    if (isObject(data) && data.wants === true && grant.key)
      (target as BroadcastChannel).postMessage({ key: grant.key });
  };
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};

/** Whether what this page last asked aloud to be done was refused for want of a key. */
export const isPageRefused = (): boolean => refused;

/** What to say while this page can't act, or null. */
export function usePageKeyNotice(): { text: string; dismiss: () => void } | null {
  const now = useSyncExternalStore(subscribe, () => refused);
  return now ? { text: NO_PAGE_KEY, dismiss: () => setRefused(false) } : null;
}
