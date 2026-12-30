import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  BOTH_FIT,
  type Choice,
  closeSide,
  commented,
  commentToolOff,
  commentToolOn,
  type Held,
  openSide,
  type PanelsState,
  pickedInPage,
  type RightView,
  reopened,
  savedPanels,
  settlePanels,
  shownPanels,
  showRight,
  startPanels,
  summonPanels,
  toggleList,
  turnPanels,
  turnView,
} from './panels.ts';
import { useLatest } from './useLatest.ts';

const KEY = 'canvas:panels';

function load(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

function save(panels: Choice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(panels));
  } catch {
    // private mode or full: it just won't persist
  }
}

export interface PanelsApi {
  shown: { claude: boolean; right: boolean };
  view: RightView;
  /** Claude's panel has opened as it is to begin with, or stayed closed: the server has said whether it can run. */
  settled: boolean;
  openClaude: () => void;
  /** Claude's panel brought up by something Claude does, which isn't the person's choice. */
  summonClaude: () => void;
  closeClaude: () => void;
  showRight: (view: RightView) => void;
  closeRight: () => void;
  /** The closed right panel opened by a button over the board (`panels.ts`). */
  reopenRight: (view: RightView) => void;
  pickedInPage: () => void;
  toggleList: () => void;
  /** The Comment tool pressed (`panels.ts`). With the interface hidden it only changes what the panel will hold. */
  commentToolOn: () => void;
  /** A comment left with the Comment tool. */
  commented: () => void;
  /** The Comment tool left, with or without a thread open in the panel. */
  commentToolOff: (threadOpen: boolean) => void;
}

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};
const bothFit = () => window.innerWidth >= BOTH_FIT;

/**
 * Which side panels show (`panels.ts`), in this window. `claudeRuns` is null until the server has said. With the
 * interface `hidden`, asking for the right panel by name only changes what it will hold.
 */
export function usePanels(claudeRuns: boolean | null, hidden = false): PanelsApi {
  // Only whether both fit is state: a resize that changes nothing else draws nothing.
  const both = useSyncExternalStore(onResize, bothFit);
  const unseen = useLatest(hidden);
  const [held, setHeld] = useState<Held>(() => startPanels(load(), window.innerWidth, claudeRuns));

  useEffect(() => {
    if (claudeRuns !== null) setHeld((h) => settlePanels(h, load(), window.innerWidth, claudeRuns));
  }, [claudeRuns]);

  useEffect(() => {
    const panels = savedPanels(held);
    if (panels) save(panels);
  }, [held]);

  const turn = useCallback((to: (s: PanelsState) => PanelsState) => setHeld((h) => turnPanels(h, to)), []);
  const actions = useMemo(
    () => ({
      openClaude: () => turn((s) => openSide(s, 'claude')),
      summonClaude: () => setHeld((h) => summonPanels(h, (s) => openSide(s, 'claude'))),
      closeClaude: () => turn((s) => closeSide(s, 'claude')),
      showRight: (view: RightView) => turn((s) => (unseen.current ? turnView : showRight)(s, view)),
      closeRight: () => turn((s) => closeSide(s, 'right')),
      reopenRight: (view: RightView) => turn((s) => reopened(s, view)),
      pickedInPage: () => turn(pickedInPage),
      toggleList: () => turn((s) => toggleList(s, window.innerWidth)),
      commentToolOn: () => turn(unseen.current ? commented : commentToolOn),
      commented: () => turn(commented),
      commentToolOff: (threadOpen: boolean) => turn((s) => commentToolOff(s, threadOpen)),
    }),
    [turn, unseen],
  );

  const { panels } = held;
  return {
    shown: shownPanels(panels, both ? BOTH_FIT : 0),
    view: panels.view,
    settled: !held.waiting,
    ...actions,
  };
}
