import { useEffect, useState } from 'react';
import type { ActivityEvent } from '../shared/activity.ts';
import { useServerEvent } from './serverEvents.ts';

const SHOWN = 100;

const isEvent = (e: unknown): e is ActivityEvent =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as ActivityEvent).event === 'string' &&
  typeof (e as ActivityEvent).at === 'string';

/** The activity log's latest events, oldest first, kept up to date from the event stream. */
export function useActivity(): ActivityEvent[] {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  useEffect(() => {
    fetch(`/__canvas/api/activity?limit=${SHOWN}`)
      .then((r) => r.json())
      .then((list: unknown) => setEvents(Array.isArray(list) ? list.filter(isEvent) : []))
      .catch(() => {});
  }, []);
  useServerEvent('activity', (e) => {
    if (isEvent(e)) setEvents((list) => [...list, e].slice(-SHOWN));
  });
  return events;
}
