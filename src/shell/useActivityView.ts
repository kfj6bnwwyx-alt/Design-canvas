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
  /** The list is chosen in place of the conversation. Never saved: the canvas starts on the conversation. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** "This page" rather than "All pages": kept while the list is away. */
  onlyPage: boolean;
  setOnlyPage: (onlyPage: boolean) => void;
  /** The events the list holds: those since it was cleared. */
  shown: ActivityEvent[];
  /** Arrived since the list was last shown: the badge on its button. */
  unseen: number;
  /** The list is on screen: everything in it has been seen. */
  see: () => void;
  /** Something has been cleared from view, which Show earlier brings back. */
  isCleared: boolean;
  clear: () => void;
  showEarlier: () => void;
}

/**
 * Whether Activity is chosen, what arrived since it last showed, and what was cleared from view. The last two are
 * remembered in this browser for the project. The log on disk is never changed by any of it.
 */
export function useActivityView(project: string | null, events: ActivityEvent[]): ActivityViewApi {
  const [open, setOpen] = useState(false);
  const [onlyPage, setOnlyPage] = useState(false);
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
  // Before the saved preferences are read there is nothing to add to.
  const see = useCallback(() => {
    if (ready) change((p) => markSeen(p, events, new Date().toISOString()));
  }, [ready, events, change]);

  return {
    open,
    setOpen,
    onlyPage,
    setOnlyPage,
    shown: visibleEvents(events, prefs.clearedAt),
    unseen: unseenCount(events, prefs),
    see,
    isCleared: prefs.clearedAt !== null,
    clear: () => change((p) => cleared(p, events, new Date().toISOString())),
    showEarlier: () => change(shownEarlier),
  };
}
