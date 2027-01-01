import { useEffect, useState } from 'react';
import type { ActivityEvent } from '../shared/activity.ts';
import { withHeard } from './activityMerge.ts';
import { acting } from './pageKey.ts';
import { retryLoad } from './retryLoad.ts';
import { useServerEvent } from './serverEvents.ts';

const SHOWN = 100;

const isEvent = (e: unknown): e is ActivityEvent =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as ActivityEvent).event === 'string' &&
  typeof (e as ActivityEvent).at === 'string';

/**
 * The activity log's latest events, oldest first, kept up to date from the event stream. `failed` while the earlier
 * ones couldn't be loaded, which is tried again until they can: the list is then missing some, not empty.
 */
export function useActivity(): { events: ActivityEvent[]; failed: boolean } {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(
    () =>
      retryLoad(
        async () => {
          const res = await acting(`/__canvas/api/activity?limit=${SHOWN}`);
          if (!res.ok) return false;
          const list: unknown = await res.json();
          if (!Array.isArray(list)) return false;
          // What the stream brought meanwhile stays: the answer may have been written before it.
          setEvents((heard) => withHeard(list.filter(isEvent), heard, SHOWN));
          setFailed(false);
          return true;
        },
        () => setFailed(true),
      ),
    [],
  );
  useServerEvent('activity', (e) => {
    if (isEvent(e)) setEvents((list) => [...list, e].slice(-SHOWN));
  });
  return { events, failed };
}
