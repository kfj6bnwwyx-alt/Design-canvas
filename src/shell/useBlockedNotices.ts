import { useEffect, useState } from 'react';
import { addNotice, type BlockedNotice, liveNotices, NOTICE_MS, parseBlocked } from './blocked.ts';

/**
 * Writes safe mode refused, from the server's event stream. Only listens while
 * safe mode is on; each notice fades NOTICE_MS after its request was last refused.
 */
export function useBlockedNotices(safe: boolean): BlockedNotice[] {
  const [notices, setNotices] = useState<BlockedNotice[]>([]);

  useEffect(() => {
    if (!safe) return;
    const events = new EventSource('/__canvas/api/events');
    events.addEventListener('blocked', (e) => {
      let b: ReturnType<typeof parseBlocked> = null;
      try {
        b = parseBlocked(JSON.parse((e as MessageEvent<string>).data));
      } catch {
        // not JSON: ignore
      }
      if (b) {
        const blocked = b;
        setNotices((list) => addNotice(liveNotices(list, Date.now()), blocked, Date.now()));
      }
    });
    return () => events.close();
  }, [safe]);

  // Drop each notice when its time is up.
  useEffect(() => {
    if (!notices.length) return;
    const next = Math.min(...notices.map((n) => n.at)) + NOTICE_MS - Date.now();
    const t = setTimeout(() => setNotices((list) => liveNotices(list, Date.now())), Math.max(next, 0) + 50);
    return () => clearTimeout(t);
  }, [notices]);

  return notices;
}
