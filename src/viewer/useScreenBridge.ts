import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHANNEL, type InspectorMessage, type ShellMessage } from '../shared/protocol.ts';
import type { ScreenSource } from '../shared/published.ts';
import { useLatest } from '../shell/useLatest.ts';
import { DraftTickets } from './draftTickets.ts';
import type { ScreenRegistry } from './registry.ts';
import {
  type Bare,
  type Links,
  LoadWatch,
  linked,
  readScreenMessage,
  unlinked,
  withBare,
  withoutBare,
} from './screenLinks.ts';
import { messageOrigin, postTarget } from './screenOrigin.ts';
import { hears } from './viewerWheel.ts';

export interface ScreenBridge {
  /** Screens whose inspector said it's ready, with their page's address. */
  links: Links;
  /** Screens whose page loaded and has no inspector; a screen not in it and not linked may still be loading. */
  bare: Bare;
  /** Post to a linked screen's inspector; nothing happens for one that isn't. */
  send: (screen: string, msg: ShellMessage) => void;
  /** A screen's frame loaded a page, for forgetting an inspector that went with the last one. */
  frameLoaded: (screen: string) => void;
  /** The linked screens now, read at the moment rather than as of the last render. */
  current: () => Links;
}

/**
 * The board's side of the conversation with each screen's inspector: answers hello, keeps which screens have one, and
 * hands every other message on, checked. Links live in a ref as well as state, so a message right after `ready` can
 * already be answered.
 */
export function useScreenBridge(
  registry: ScreenRegistry,
  sources: Record<string, ScreenSource>,
  onMessage: (screen: string, msg: InspectorMessage) => void,
  boardOrigin: string = location.origin,
): ScreenBridge {
  const [links, setLinks] = useState<Links>({});
  const current = useRef<Links>({});
  const [bare, setBare] = useState<Bare>(new Set());
  const handler = useLatest(onMessage);
  const sourcesRef = useLatest(sources);

  const update = useCallback((next: Links) => {
    if (next === current.current) return;
    current.current = next;
    setLinks(next);
  }, []);
  const watch = useMemo(
    () =>
      new LoadWatch((screen) => {
        update(unlinked(current.current, screen));
        setBare((b) => withBare(b, screen));
      }),
    [update],
  );
  useEffect(() => () => watch.stop(), [watch]);
  const tickets = useMemo(() => new DraftTickets(), []);

  const post = useCallback(
    (screen: string, msg: ShellMessage) => {
      const target = postTarget(sourcesRef.current[screen], boardOrigin);
      if (target) registry.get(screen)?.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, target);
    },
    [registry, sourcesRef, boardOrigin],
  );

  const send = useCallback(
    (screen: string, msg: ShellMessage) => {
      if (current.current[screen] !== undefined) post(screen, msg);
    },
    [post],
  );

  /** A new page said hello: whatever was linked went with the last one. */
  const greet = useCallback(
    (screen: string) => {
      watch.hello(screen);
      setBare((b) => withoutBare(b, screen));
      update(unlinked(current.current, screen));
      post(screen, { type: 'welcome', ticket: tickets.hello(registry.get(screen), sourcesRef.current[screen]) });
    },
    [watch, update, post, tickets, registry, sourcesRef],
  );

  const take = useCallback(
    (screen: string, msg: InspectorMessage) => {
      if (msg.type === 'ready' || msg.type === 'navigated') update(linked(current.current, screen, msg.url));
      // Nothing but `ready` is heard from a screen that hasn't said it.
      if (current.current[screen] !== undefined) handler.current(screen, msg);
    },
    [update, handler],
  );

  useEffect(() => {
    const originOf = (screen: string) => messageOrigin(sourcesRef.current[screen], boardOrigin);
    const listen = (e: MessageEvent) => {
      const got = readScreenMessage(e, (win) => registry.screenOf(win), originOf);
      if (!got) return;
      const { screen, msg, ticket } = got;
      if (msg.type === 'hello') return greet(screen);
      if (hears(tickets, registry.get(screen), msg, ticket)) take(screen, msg);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [registry, greet, take, tickets, sourcesRef, boardOrigin]);

  const frameLoaded = useCallback((screen: string) => watch.loaded(screen), [watch]);

  const now = useCallback(() => current.current, []);

  return useMemo(() => ({ links, bare, send, frameLoaded, current: now }), [links, bare, send, frameLoaded, now]);
}
