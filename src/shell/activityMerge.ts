import type { ActivityEvent } from '../shared/activity.ts';

const sameEvent = (a: ActivityEvent, b: ActivityEvent) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The log as loaded, with what the event stream brought while the load was on its way: an event the load doesn't
 * carry was made after the server answered, and goes at the end. The last `shown` are kept.
 */
export function withHeard(loaded: ActivityEvent[], heard: ActivityEvent[], shown: number): ActivityEvent[] {
  const late = heard.filter((e) => !loaded.some((l) => sameEvent(l, e)));
  return [...loaded, ...late].slice(-shown);
}
