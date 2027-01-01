import { useEffect } from 'react';
import { KeyedEvents } from './keyedEvents.ts';
import { TAB_ID } from './tabId.ts';
import { useLatest } from './useLatest.ts';

// One event stream for the whole shell: browsers allow only about six open
// connections per origin, and every screen's page already uses some.
let source: KeyedEvents | null = null;
let users = 0;

function open(): KeyedEvents {
  users++;
  source ??= new KeyedEvents(`/__canvas/api/events?tab=${TAB_ID}`);
  return source;
}

function close(): void {
  users--;
  if (users === 0) {
    source?.close();
    source = null;
  }
}

/** Run `handler` with each `event` the server sends (parsed JSON; unparsable events are skipped). */
export function useServerEvent(event: string, handler: (data: unknown) => void, enabled = true): void {
  const latest = useLatest(handler);
  useEffect(() => {
    if (!enabled) return;
    const es = open();
    const listener = (e: Event) => {
      let data: unknown;
      try {
        data = JSON.parse((e as MessageEvent<string>).data);
      } catch {
        return;
      }
      latest.current(data);
    };
    es.addEventListener(event, listener);
    return () => {
      es.removeEventListener(event, listener);
      close();
    };
  }, [event, enabled, latest]);
}
