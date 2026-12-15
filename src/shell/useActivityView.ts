import { useCallback, useEffect, useState } from 'react';
import type { ActivityEvent } from '../shared/activity.ts';
import {
  type ActivityPrefs,
  cleared,
  FRESH_PREFS,
  loadPrefs,
  markSeen,
  savePrefs,
  shownEarlier,
  unseenCount,
  visibleEvents,
} from './activityView.ts';

export interface ActivityViewApi {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The events the panel lists: those since it was cleared. */
  shown: ActivityEvent[];
  /** Arrived since the section was last open: the badge on its collapsed row. */
  unseen: number;
  /** Something has been cleared from view, which Show earlier brings back. */
  isCleared: boolean;
  clear: () => void;
  showEarlier: () => void;
}

/**
 * Whether Activity is open, what arrived since it last was, and what was cleared from view, remembered in this
 * browser for the project. The log on disk is never changed by any of it.
 */
export function useActivityView(project: string | null, events: ActivityEvent[]): ActivityViewApi {
  const [prefs, setPrefs] = useState<ActivityPrefs>(FRESH_PREFS);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!project) return;
    // First look at a project: what is in the log now is not new.
    setPrefs(markSeen(loadPrefs(project), [], new Date().toISOString()));
    setLoadedFor(project);
  }, [project]);

  const change = useCallback(
    (update: (p: ActivityPrefs) => ActivityPrefs) =>
      setPrefs((p) => {
        const next = update(p);
        if (next !== p && project) savePrefs(project, next);
        return next;
      }),
    [project],
  );

  const ready = project !== null && loadedFor === project;
  // While it is open everything that arrives is seen as it does.
  useEffect(() => {
    if (ready && prefs.open) change((p) => markSeen(p, events, new Date().toISOString()));
  }, [ready, prefs.open, events, change]);

  return {
    open: prefs.open,
    setOpen: (open) => change((p) => ({ ...p, open })),
    shown: visibleEvents(events, prefs.clearedAt),
    unseen: unseenCount(events, prefs),
    isCleared: prefs.clearedAt !== null,
    clear: () => change((p) => cleared(p, events, new Date().toISOString())),
    showEarlier: () => change(shownEarlier),
  };
}
