// Which side panels show: Claude's on the left, and the right one with what it is showing. The person's view of the
// canvas, so it is kept in the browser and changes nothing in the board or undo (as `panelSizes.ts` is).

export type RightTab = 'board' | 'layers' | 'controls' | 'components';
export type RightView = RightTab | 'comments';
export type Side = 'claude' | 'right';

export interface PanelsState {
  claude: boolean;
  right: boolean;
  /** The last one opened, which is the one shown where there's room for one. */
  last: Side;
  view: RightView;
  /** The tab that shows, or showed before the comments. */
  tab: RightTab;
  /** What `O` goes to. */
  listTab: 'board' | 'layers';
  /** The Comment tool turned the panel to the threads, so leaving it goes back to `tab`. Never saved. */
  byTool: boolean;
}

/** The narrowest window with room for both panels and a board between them. */
export const BOTH_FIT = 1040;
/** The narrowest window Claude's panel is open in before the person has said. */
export const CLAUDE_OPENS_FROM = 1440;

/** The sides the person has chosen. */
export type Choice = Partial<Record<Side, boolean>>;

/** What untrusted saved JSON says the person chose. */
function choiceIn(saved: unknown): Choice {
  const of = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const choice: Choice = {};
  for (const side of ['claude', 'right'] as const) {
    const v = of[side];
    if (typeof v === 'boolean') choice[side] = v;
  }
  return choice;
}

/** The panels to begin with, from untrusted saved JSON where the person has chosen. */
export function initialPanels(saved: unknown, width: number, claudeRuns: boolean): PanelsState {
  const choice = choiceIn(saved);
  const claude = choice.claude ?? (claudeRuns && width >= CLAUDE_OPENS_FROM);
  const right = choice.right ?? true;
  const last = right ? 'right' : 'claude';
  return { claude, right, last, view: 'controls', tab: 'controls', listTab: 'board', byTool: false };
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

/** What the right panel holds, changed where it is: a closed one stays closed. */
export function turnView(s: PanelsState, view: RightView): PanelsState {
  const tab = view === 'comments' ? s.tab : view;
  const listTab = view === 'board' || view === 'layers' ? view : s.listTab;
  return { ...s, view, tab, listTab, byTool: false };
}

/** Asked for by name: opens the right panel. */
export function showRight(s: PanelsState, view: RightView): PanelsState {
  return turnView(openSide(s, 'right'), view);
}

/** A closed panel opened again: on the view it has, nothing has turned it, so the Comment tool's turn still holds. */
export function reopened(s: PanelsState, view: RightView): PanelsState {
  return view === s.view ? openSide(s, 'right') : showRight(s, view);
}

/** An element picked in a page: never opens it, and leaves Layers. */
export function pickedInPage(s: PanelsState): PanelsState {
  return s.view === 'layers' ? s : turnView(s, 'controls');
}

/** Whether the right panel's view is one of its two lists. */
export const listShows = (view: RightView): boolean => view === 'board' || view === 'layers';

/** What `O` does, by what shows now. */
export function toggleList(s: PanelsState, width: number): PanelsState {
  const listed = shownPanels(s, width).right && listShows(s.view);
  return showRight(s, listed ? 'controls' : s.listTab);
}

/** A comment left with the Comment tool: the threads, where the panel is, never opening it. */
export function commented(s: PanelsState): PanelsState {
  return s.view === 'comments' ? s : { ...turnView(s, 'comments'), byTool: true };
}

/** The Comment tool pressed: the threads, opening the panel. */
export function commentToolOn(s: PanelsState): PanelsState {
  return commented(openSide(s, 'right'));
}

/**
 * The Comment tool left: back to the tab, if the tool left the panel on the list of threads. With a thread open the
 * panel stays, and the tool's turn is over either way: the next tool pressed turns nothing.
 */
export function commentToolOff(s: PanelsState, threadOpen: boolean): PanelsState {
  if (!s.byTool) return s;
  return threadOpen ? { ...s, byTool: false } : turnView(s, s.tab);
}

/** The panels with what decides when Claude's opens and what is saved. */
export interface Held {
  panels: PanelsState;
  /** Still to hear whether Claude can run. */
  waiting: boolean;
  /** Claude's panel was opened or closed while waiting, so what it would begin as no longer counts. */
  claudeSet: boolean;
  /** What the person chose, which alone is saved: a default, or what Claude brought up, is never frozen into a choice. */
  choice: Choice;
}

/** `claudeRuns` is null until the server has said: Claude's panel waits closed. */
export function startPanels(saved: unknown, width: number, claudeRuns: boolean | null): Held {
  const panels = initialPanels(saved, width, claudeRuns ?? false);
  const waiting = claudeRuns === null;
  return {
    panels: waiting ? { ...panels, claude: false, last: 'right' } : panels,
    waiting,
    claudeSet: false,
    choice: choiceIn(saved),
  };
}

/** A change that isn't the person's: something Claude did brings its panel up. */
export function summonPanels(held: Held, turn: (s: PanelsState) => PanelsState): Held {
  const panels = turn(held.panels);
  return { ...held, panels, claudeSet: held.claudeSet || panels.claude !== held.panels.claude };
}

/** A change the person made. */
export function turnPanels(held: Held, turn: (s: PanelsState) => PanelsState): Held {
  const next = summonPanels(held, turn);
  const choice = { ...held.choice };
  for (const side of ['claude', 'right'] as const)
    if (next.panels[side] !== held.panels[side]) choice[side] = next.panels[side];
  return { ...next, choice };
}

/** The server has said: Claude's panel opens as saved or as the window allows. */
export function settlePanels(held: Held, saved: unknown, width: number, claudeRuns: boolean): Held {
  if (!held.waiting) return held;
  const claude = held.claudeSet ? held.panels.claude : initialPanels(saved, width, claudeRuns).claude;
  const last = held.panels.right ? held.panels.last : 'claude';
  return { ...held, waiting: false, panels: { ...held.panels, claude, last } };
}

/** What to keep in the browser, or null while there is nothing the person chose or Claude is unheard from. */
export function savedPanels(held: Held): Choice | null {
  if (held.waiting || !Object.keys(held.choice).length) return null;
  return held.choice;
}

/** The component whose page someone can see: none with the panel closed or hidden, or on another tab. */
export function componentInView<T>(
  open: T | null,
  { shown, view }: { shown: { right: boolean }; view: RightView },
  hidden: boolean,
): T | null {
  return shown.right && view === 'components' && !hidden ? open : null;
}

/**
 * What is on screen. With the interface hidden, or a screen stepped through, neither panel is, but Claude's while it
 * waits for a yes.
 */
export function appLayout(
  shown: { claude: boolean; right: boolean },
  hidden: boolean,
  waiting: boolean,
): { claude: boolean; right: boolean; className: string } {
  const on = hidden ? { claude: waiting, right: false } : shown;
  const classes = ['app', hidden && !waiting && 'ui-hidden', on.claude && 'has-claude', on.right && 'has-right'];
  return { ...on, className: classes.filter(Boolean).join(' ') };
}
