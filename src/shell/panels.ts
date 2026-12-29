// Which side panels show: Claude's on the left, and the right one with what it is showing. The person's view of the
// canvas, so it is kept in the browser and changes nothing in the board or undo (as `panelSizes.ts` is).

export type RightTab = 'board' | 'layers' | 'controls';
export type RightView = RightTab | 'comments';
export type Side = 'claude' | 'right';

export interface PanelsState {
  claude: boolean;
  right: boolean;
  /** The last one opened, which is the one shown where there's room for one. */
  last: Side;
  view: RightView;
  /** What `O` goes to. */
  listTab: 'board' | 'layers';
}

/** The narrowest window with room for both panels and a board between them. */
export const BOTH_FIT = 1040;
/** The narrowest window Claude's panel is open in before the person has said. */
export const CLAUDE_OPENS_FROM = 1440;

const flag = (saved: unknown, side: Side, otherwise: boolean): boolean => {
  const v = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>)[side] : undefined;
  return typeof v === 'boolean' ? v : otherwise;
};

/** The panels to begin with, from untrusted saved JSON where the person has chosen. */
export function initialPanels(saved: unknown, width: number, claudeRuns: boolean): PanelsState {
  const claude = flag(saved, 'claude', claudeRuns && width >= CLAUDE_OPENS_FROM);
  const right = flag(saved, 'right', true);
  return { claude, right, last: right ? 'right' : 'claude', view: 'controls', listTab: 'board' };
}

export function shownPanels(s: PanelsState, width: number): { claude: boolean; right: boolean } {
  if (width >= BOTH_FIT || !(s.claude && s.right)) return { claude: s.claude, right: s.right };
  return { claude: s.last === 'claude', right: s.last === 'right' };
}

export function openSide(s: PanelsState, side: Side): PanelsState {
  return { ...s, [side]: true, last: side };
}

export function closeSide(s: PanelsState, side: Side): PanelsState {
  return { ...s, [side]: false };
}

/** Asked for by name: opens the right panel. */
export function showRight(s: PanelsState, view: RightView): PanelsState {
  const listTab = view === 'board' || view === 'layers' ? view : s.listTab;
  return { ...openSide(s, 'right'), view, listTab };
}

/** An element picked in a page: never opens it, and leaves Layers. */
export function pickedInPage(s: PanelsState): PanelsState {
  return s.view === 'layers' ? s : { ...s, view: 'controls' };
}

/** What `O` does, by what shows now. */
export function toggleList(s: PanelsState, width: number): PanelsState {
  const listed = shownPanels(s, width).right && (s.view === 'board' || s.view === 'layers');
  return showRight(s, listed ? 'controls' : s.listTab);
}

/** The panels with what decides when Claude's opens and what is saved. */
export interface Held {
  panels: PanelsState;
  /** Still to hear whether Claude can run. */
  waiting: boolean;
  /** The person opened Claude's panel while waiting, so what it would begin as no longer counts. */
  claudeSet: boolean;
  /** The person has opened or closed a side. */
  chosen: boolean;
}

/** `claudeRuns` is null until the server has said: Claude's panel waits closed. */
export function startPanels(saved: unknown, width: number, claudeRuns: boolean | null): Held {
  const panels = initialPanels(saved, width, claudeRuns ?? false);
  const waiting = claudeRuns === null;
  return {
    panels: waiting ? { ...panels, claude: false, last: 'right' } : panels,
    waiting,
    claudeSet: false,
    chosen: false,
  };
}

/** A change the person made. */
export function turnPanels(held: Held, turn: (s: PanelsState) => PanelsState): Held {
  const panels = turn(held.panels);
  const claude = panels.claude !== held.panels.claude;
  const chosen = held.chosen || claude || panels.right !== held.panels.right;
  return { ...held, panels, claudeSet: held.claudeSet || claude, chosen };
}

/** The server has said: Claude's panel opens as saved or as the window allows. */
export function settlePanels(held: Held, saved: unknown, width: number, claudeRuns: boolean): Held {
  if (!held.waiting) return held;
  const claude = held.claudeSet ? held.panels.claude : initialPanels(saved, width, claudeRuns).claude;
  const last = held.panels.right ? held.panels.last : 'claude';
  return { ...held, waiting: false, panels: { ...held.panels, claude, last } };
}

/** What to keep in the browser, or null while there is nothing the person chose or Claude is unheard from. */
export function savedPanels(held: Held): { claude: boolean; right: boolean } | null {
  if (held.waiting || !held.chosen) return null;
  return { claude: held.panels.claude, right: held.panels.right };
}
