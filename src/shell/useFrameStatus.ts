import { useState } from 'react';

/** What each screen's page has told the shell: whether it's connected, its title, and previews that lost their element. */
export function useFrameStatus() {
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
    pageLeaving: (frameId: string) => setConnected((c) => ({ ...c, [frameId]: false })),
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
