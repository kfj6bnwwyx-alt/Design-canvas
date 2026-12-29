import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type Choice,
  closeSide,
  type Held,
  openSide,
  type PanelsState,
  pickedInPage,
  type RightTab,
  type RightView,
  savedPanels,
  settlePanels,
  shownPanels,
  showRight,
  startPanels,
  summonPanels,
  toggleComments,
  toggleList,
  turnPanels,
} from './panels.ts';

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
  listTab: Exclude<RightTab, 'controls'>;
  openClaude: () => void;
  /** Claude's panel brought up by something Claude does, which isn't the person's choice. */
  summonClaude: () => void;
  closeClaude: () => void;
  showRight: (view: RightView) => void;
  closeRight: () => void;
  pickedInPage: () => void;
  toggleList: () => void;
  toggleComments: () => void;
}

/** Which side panels show (`panels.ts`), in this window. `claudeRuns` is null until the server has said. */
export function usePanels(claudeRuns: boolean | null): PanelsApi {
  const [width, setWidth] = useState(() => window.innerWidth);
  const [held, setHeld] = useState<Held>(() => startPanels(load(), window.innerWidth, claudeRuns));

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
      showRight: (view: RightView) => turn((s) => showRight(s, view)),
      closeRight: () => turn((s) => closeSide(s, 'right')),
      pickedInPage: () => turn(pickedInPage),
      toggleList: () => turn((s) => toggleList(s, window.innerWidth)),
      toggleComments: () => turn((s) => toggleComments(s, window.innerWidth)),
    }),
    [turn],
  );

  const { panels } = held;
  return {
    shown: shownPanels(panels, width),
    view: panels.view,
    settled: !held.waiting,
    listTab: panels.listTab,
    ...actions,
  };
}
