import { useState } from 'react';
import { without } from './frameSizeParts.ts';
import { tellScreen } from './screenLife.ts';

export interface FrameStatusApi {
  connected: Record<string, boolean>;
  titles: Record<string, string>;
  /** Per screen, the element ids whose previews couldn't find their element on this load. */
  detached: Record<string, Set<string>>;
  setTitle: (frameId: string, title: string) => void;
  pageLoaded: (frameId: string, title: string) => void;
  pageLeaving: (frameId: string) => void;
  /** The screen left the board. */
  forget: (frameId: string) => void;
  elementsDetached: (frameId: string, ids: string[]) => void;
  elementAttached: (frameId: string, id: string) => void;
}

/** What each screen's page has told the shell: whether it's connected, its title, and previews that lost their element. */
export function useFrameStatus(): FrameStatusApi {
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  // Per screen, the element ids whose previews couldn't find their element on this load.
  const [detached, setDetached] = useState<Record<string, Set<string>>>({});

  const setTitle = (frameId: string, title: string) => setTitles((t) => ({ ...t, [frameId]: title }));

  return {
    connected,
    titles,
    detached,
    setTitle,
    pageLoaded: (frameId: string, title: string) => {
      setConnected((c) => ({ ...c, [frameId]: true }));
      setDetached((d) => ({ ...d, [frameId]: new Set() }));
      setTitle(frameId, title);
    },
    pageLeaving: (frameId: string) =>
      tellScreen('leaving', frameId, {
        status: { disconnected: (id) => setConnected((c) => ({ ...c, [id]: false })) },
      }),
    forget: (frameId: string) => {
      setConnected((c) => without(c, frameId));
      setTitles((t) => without(t, frameId));
      setDetached((d) => without(d, frameId));
    },
    elementsDetached: (frameId: string, ids: string[]) =>
      setDetached((d) => ({ ...d, [frameId]: new Set([...(d[frameId] ?? []), ...ids]) })),
    elementAttached: (frameId: string, id: string) =>
      setDetached((d) => {
        const next = new Set(d[frameId]);
        next.delete(id);
        return { ...d, [frameId]: next };
      }),
  };
}
