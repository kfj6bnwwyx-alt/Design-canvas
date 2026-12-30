// How the Activity section is looked at: open or collapsed, what has arrived since it was last open, and what was
// cleared from view. All of it is the browser's own view of the log, kept per project: the log itself
// (`.canvas/activity.jsonl`) is never touched, so Claude reads it all and nothing is lost by clearing.
import type { ActivityEvent } from '../shared/activity.ts';

export interface ActivityPrefs {
  open: boolean;
  /** The time of the newest event seen with the section open, or when it was first looked at; null before either. */
  seenAt: string | null;
  /** Events at or before this time are hidden from the panel; null shows all. */
  clearedAt: string | null;
}

export const FRESH_PREFS: ActivityPrefs = { open: false, seenAt: null, clearedAt: null };

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** Saved preferences from untrusted JSON. */
export function parsePrefs(data: unknown): ActivityPrefs {
  const d = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    open: d.open === true,
    seenAt: isTime(d.seenAt) ? d.seenAt : null,
    clearedAt: isTime(d.clearedAt) ? d.clearedAt : null,
  };
}

const after = (at: string, than: string | null) => than === null || Date.parse(at) > Date.parse(than);

/** The events the panel lists: those after the cleared time. */
export function visibleEvents(events: ActivityEvent[], clearedAt: string | null): ActivityEvent[] {
  return clearedAt === null ? events : events.filter((e) => after(e.at, clearedAt));
}

/** How many of the listed events arrived since the section was last open: what the badge says, nothing when zero. */
export function unseenCount(events: ActivityEvent[], prefs: ActivityPrefs): number {
  if (prefs.seenAt === null) return 0;
  return visibleEvents(events, prefs.clearedAt).filter((e) => after(e.at, prefs.seenAt)).length;
}

/** The time of the newest event, or null with none. */
export function newestAt(events: ActivityEvent[]): string | null {
  let best: string | null = null;
  for (const e of events) if (best === null || Date.parse(e.at) > Date.parse(best)) best = e.at;
  return best;
}

/** Seen up to the newest event: what opening the section, or an event arriving while it is open, does. */
export function markSeen(prefs: ActivityPrefs, events: ActivityEvent[], now: string): ActivityPrefs {
  const seenAt = newestAt(events) ?? prefs.seenAt ?? now;
  const later = prefs.seenAt !== null && Date.parse(prefs.seenAt) > Date.parse(seenAt) ? prefs.seenAt : seenAt;
  return later === prefs.seenAt ? prefs : { ...prefs, seenAt: later };
}

/** Hide everything so far from the panel. The count starts again from here too. */
export function cleared(prefs: ActivityPrefs, events: ActivityEvent[], now: string): ActivityPrefs {
  const at = newestAt(events);
  const upTo = at !== null && Date.parse(at) > Date.parse(now) ? at : now;
  return { ...prefs, clearedAt: upTo, seenAt: upTo };
}

/** Bring back what was cleared. */
export const shownEarlier = (prefs: ActivityPrefs): ActivityPrefs => ({ ...prefs, clearedAt: null });

/** What the section says with nothing to list: on this page alone, or in the whole log. */
export function emptySays(onlyPage: boolean, isCleared: boolean): string {
  if (onlyPage) return isCleared ? 'Nothing on this page since you cleared it.' : 'Nothing on this page yet.';
  return isCleared ? 'Nothing since you cleared it.' : 'Nothing yet: sending an edit starts the log.';
}

const key = (project: string) => `canvas:activity:${project}`;

export function loadPrefs(project: string): ActivityPrefs {
  try {
    const raw = localStorage.getItem(key(project));
    return raw === null ? FRESH_PREFS : parsePrefs(JSON.parse(raw));
  } catch {
    return FRESH_PREFS;
  }
}

export function savePrefs(project: string, prefs: ActivityPrefs): void {
  try {
    localStorage.setItem(key(project), JSON.stringify(prefs));
  } catch {
    // private mode or full: it just won't persist
  }
}
