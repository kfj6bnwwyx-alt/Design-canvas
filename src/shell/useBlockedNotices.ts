import { useEffect, useState } from 'react';
import { addNotice, type BlockedNotice, liveNotices, NOTICE_MS, parseBlocked } from './blocked.ts';
import { useServerEvent } from './serverEvents.ts';

/**
 * Writes safe mode refused, from the server's event stream. Only listens while
 * safe mode is on; each notice fades NOTICE_MS after its request was last refused.
 */
export function useBlockedNotices(safe: boolean): BlockedNotice[] {
  const [notices, setNotices] = useState<BlockedNotice[]>([]);

  useServerEvent(
    'blocked',
    (data) => {
      const b = parseBlocked(data);
      if (b) setNotices((list) => addNotice(liveNotices(list, Date.now()), b, Date.now()));
    },
    safe,
  );

  // Drop each notice when its time is up.
  useEffect(() => {
    if (!notices.length) return;
    const next = Math.min(...notices.map((n) => n.at)) + NOTICE_MS - Date.now();
    const t = setTimeout(() => setNotices((list) => liveNotices(list, Date.now())), Math.max(next, 0) + 50);
    return () => clearTimeout(t);
  }, [notices]);

  return notices;
}
