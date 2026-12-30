// The board's right-click menu: what it's for, where it opens, and moving through it with keys. The entries reuse the
// board's own actions (the panel's); this only says which apply to what was right-clicked.

import { DEVICE_NAMES } from '../shared/devices.ts';
import { isTyping } from '../shared/input.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { ClickedElement } from '../shared/protocol.ts';
import { showsPage } from './addPages.ts';
import type { Board, CanvasItem, FrameModel } from './board.ts';
import type { Size } from './camera.ts';
import { FULL_BOARD, FULL_DOCS, FULL_HEADINGS, FULL_NOTES } from './duplicates.ts';
import { elementLabel, shownText } from './names.ts';
import { type Selection, selectionBox } from './selection.ts';
import { inSizeSet } from './sizeSets.ts';
import type { View } from './viewport.ts';

/** Where the menu is open, in window px, and what for: a thing on the board, or the board itself. */
export interface MenuAt {
  item: CanvasItem | null;
  x: number;
  y: number;
  /** A screen asked for it, which a page's script could have: its rows wait a moment before taking a click. */
  fromScreen?: boolean;
  /** Opened from the keyboard: it starts on its first row. One a pointer opened has no current row until an arrow
   * key or the pointer picks one, so Enter or Space straight away chooses nothing. */
  byKey?: boolean;
  /** For a screen's menu: what was selected when it opened. It isn't selected itself until the person takes it up. */
  before?: CanvasItem | null;
  /** The element of the screen's page it was opened on, which has rows of its own above the screen's. */
  element?: ClickedElement;
}

const same = (a: CanvasItem | null | undefined, b: CanvasItem | null) =>
  a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);

/** Whether an open menu still belongs: its item is what's selected, or a screen's menu still sees the selection it found. */
export function menuFits(menu: MenuAt, sel: CanvasItem | null): boolean {
  if (!menu.item || same(menu.item, sel)) return true;
  return !!menu.fromScreen && menu.before !== undefined && same(menu.before, sel);
}

export type MenuEntry =
  | {
      kind: 'item';
      label: string;
      /** What it acts on, said in its name to assistive technology where another row of the menu reads the same. */
      about?: string;
      /** The shortcut that does the same, shown beside it. */
      keys?: string;
      disabled?: boolean;
      /** A setting that's on or off; `radio` when it's one of several. */
      checked?: boolean;
      radio?: boolean;
      danger?: boolean;
      /** Why it's greyed out, shown on hover. */
      hint?: string;
      run: () => void;
    }
  | { kind: 'submenu'; label: string; disabled?: boolean; hint?: string; entries: MenuEntry[] }
  | { kind: 'separator' }
  /** What the menu is for: a quiet first row that can't be chosen. */
  | { kind: 'heading'; label: string };

const SEPARATOR: MenuEntry = { kind: 'separator' };

/** What can be done to a screen, from the menu. Each is one of the board's actions, for this screen. */
export interface ScreenMenuActions {
  /** Why it can't be duplicated, pasted, or shown at these sizes, now (duplicates.ts, boardClipboard.ts, sizeSets.ts); null when it can. */
  whyNot: { duplicate: string | null; paste: string | null; sizes: (devices: string[]) => string | null };
  duplicate: () => void;
  copy: () => void;
  paste: () => void;
  duplicateAsVariant: () => void;
  addSizes: (devices: string[]) => void;
  resize: (device: string) => void;
  reload: () => void;
  fitHeight: () => void;
  setReady: (ready: boolean) => void;
  detach: () => void;
  copyName: () => void;
  /** Absent when Claude can't be asked. */
  askClaude?: () => void;
  remove: () => void;
}

export { FULL_BOARD };

/** "Show at other sizes": all that are missing at once, or one; those already shown are ticked. */
function sizesEntries(
  missing: string[],
  addSizes: (devices: string[]) => void,
  whyNot: (devices: string[]) => string | null,
): MenuEntry[] {
  const allRefused = missing.length ? whyNot(missing) : null;
  return [
    {
      kind: 'item',
      label: 'All sizes',
      disabled: !missing.length || !!allRefused,
      ...(allRefused && { hint: allRefused }),
      run: () => addSizes(missing),
    },
    SEPARATOR,
    ...DEVICE_NAMES.map((device): MenuEntry => {
      const shown = !missing.includes(device);
      return {
        kind: 'item',
        label: device,
        checked: shown,
        disabled: shown || !!whyNot([device]),
        run: () => addSizes([device]),
      };
    }),
  ];
}

const sizeEntries = (frame: FrameModel, resize: (device: string) => void): MenuEntry[] =>
  DEVICE_NAMES.map((device) => ({
    kind: 'item',
    label: device,
    checked: frame.device === device,
    radio: true,
    run: () => resize(device),
  }));

/** A screen's menu. A variant's other sizes would have none of its edits, so it has none (as in the panel). */
export function screenEntries(frame: FrameModel, frames: FrameModel[], act: ScreenMenuActions): MenuEntry[] {
  const full = frames.length >= MAX_SCREENS ? { disabled: true, hint: FULL_BOARD } : {};
  const refused = (why: string | null) => (why ? { disabled: true, hint: why } : {});
  const missing = DEVICE_NAMES.filter((d) => !showsPage(frames, frame.path, d));
  // Greyed out when not one of the missing sizes can go.
  const noSize = missing.length && missing.every((d) => act.whyNot.sizes([d])) ? act.whyNot.sizes([missing[0]]) : null;
  return [
    { kind: 'item', label: 'Duplicate', keys: '⌘D', run: act.duplicate, ...refused(act.whyNot.duplicate) },
    { kind: 'item', label: 'Copy', keys: '⌘C', run: act.copy },
    { kind: 'item', label: 'Paste', keys: '⌘V', run: act.paste, ...refused(act.whyNot.paste) },
    { kind: 'item', label: 'Duplicate as variant', run: act.duplicateAsVariant, ...full },
    {
      kind: 'submenu',
      label: 'Show at other sizes',
      disabled: !!frame.variant,
      ...refused(noSize),
      entries: sizesEntries(missing, act.addSizes, act.whyNot.sizes),
    },
    ...(inSizeSet(frames, frame) ? [{ kind: 'item', label: 'Detach from its sizes', run: act.detach } as const] : []),
    SEPARATOR,
    { kind: 'submenu', label: 'Screen size', entries: sizeEntries(frame, act.resize) },
    { kind: 'item', label: 'Reload', run: act.reload },
    { kind: 'item', label: 'Fit height', run: act.fitHeight },
    { kind: 'item', label: 'Ready for dev', checked: !!frame.ready, run: () => act.setReady(!frame.ready) },
    SEPARATOR,
    { kind: 'item', label: 'Copy name', keys: '⇧C', disabled: !act.copyName, run: () => act.copyName?.() },
    { kind: 'item', label: 'Ask Claude', disabled: !act.askClaude, run: () => act.askClaude?.() },
    SEPARATOR,
    {
      kind: 'item',
      label: frame.variant ? 'Discard variant' : 'Delete',
      keys: '⌫',
      danger: true,
      // The last screen stays.
      disabled: frames.length < 2,
      run: act.remove,
    },
  ];
}

export interface CardMenuActions {
  open: () => void;
  /** Absent when it can't be duplicated, for the reason in `whyNotDuplicated`. */
  duplicate?: () => void;
  whyNotDuplicated?: string | null;
  /** A note copies and pastes; a document card does neither. */
  copy?: () => void;
  paste?: () => void;
  whyNotPasted?: string | null;
  edit?: () => void;
  hiddenFromAI: boolean;
  setHiddenFromAI: (hidden: boolean) => void;
  remove: () => void;
}

/** A note's menu. */
export const noteEntries = (act: CardMenuActions): MenuEntry[] => [
  { kind: 'item', label: 'Edit text', run: act.open },
  {
    kind: 'item',
    label: 'Duplicate',
    keys: '⌘D',
    disabled: !act.duplicate,
    ...(!act.duplicate && { hint: act.whyNotDuplicated ?? FULL_NOTES }),
    run: () => act.duplicate?.(),
  },
  { kind: 'item', label: 'Copy', keys: '⌘C', run: () => act.copy?.() },
  {
    kind: 'item',
    label: 'Paste',
    keys: '⌘V',
    disabled: !!act.whyNotPasted,
    ...(act.whyNotPasted && { hint: act.whyNotPasted }),
    run: () => act.paste?.(),
  },
  {
    kind: 'item',
    label: 'Hide from AI',
    checked: act.hiddenFromAI,
    run: () => act.setHiddenFromAI(!act.hiddenFromAI),
  },
  SEPARATOR,
  { kind: 'item', label: 'Delete', keys: '⌫', danger: true, run: act.remove },
];

/** A heading's menu: a note's, but with no Hide from AI: a heading labels, and Claude reads it. */
export const headingEntries = (act: Omit<CardMenuActions, 'hiddenFromAI' | 'setHiddenFromAI'>): MenuEntry[] => [
  { kind: 'item', label: 'Edit text', run: act.open },
  {
    kind: 'item',
    label: 'Duplicate',
    keys: '⌘D',
    disabled: !act.duplicate,
    ...(!act.duplicate && { hint: act.whyNotDuplicated ?? FULL_HEADINGS }),
    run: () => act.duplicate?.(),
  },
  { kind: 'item', label: 'Copy', keys: '⌘C', run: () => act.copy?.() },
  {
    kind: 'item',
    label: 'Paste',
    keys: '⌘V',
    disabled: !!act.whyNotPasted,
    ...(act.whyNotPasted && { hint: act.whyNotPasted }),
    run: () => act.paste?.(),
  },
  SEPARATOR,
  { kind: 'item', label: 'Delete', keys: '⌫', danger: true, run: act.remove },
];

/** A document card's menu. Its Duplicate makes a file of its own, with a card beside this one (duplicates.ts). */
export const docEntries = (act: CardMenuActions): MenuEntry[] => [
  { kind: 'item', label: 'Open', keys: '↵', run: act.open },
  { kind: 'item', label: 'Edit', run: () => act.edit?.() },
  {
    kind: 'item',
    label: 'Duplicate',
    disabled: !act.duplicate,
    ...(!act.duplicate && { hint: act.whyNotDuplicated ?? FULL_DOCS }),
    run: () => act.duplicate?.(),
  },
  {
    kind: 'item',
    label: 'Hide from AI',
    checked: act.hiddenFromAI,
    run: () => act.setHiddenFromAI(!act.hiddenFromAI),
  },
  SEPARATOR,
  { kind: 'item', label: 'Remove card', keys: '⌫', danger: true, run: act.remove },
];

export const lineEntries = (remove: () => void): MenuEntry[] => [
  { kind: 'item', label: 'Delete', keys: '⌫', danger: true, run: remove },
];

/** Pasting from the empty board's menu: what it does, and why it can't now (null when it can). */
export interface BoardPaste {
  run: () => void;
  why: string | null;
}

/** Drawing a screen where the board was right-clicked: what it does, and why it can't now (null when it can). */
export interface BoardDraw {
  run: () => void;
  why: string | null;
}

/** The empty board's menu: the toolbar's adding, pasting what was copied, and seeing everything. */
export const boardEntries = (
  run: (action: 'add-frame' | 'add-draft' | 'add-note' | 'add-heading' | 'add-doc' | 'zoom-fit') => void,
  paste: BoardPaste,
  draw: BoardDraw,
) =>
  [
    { kind: 'item', label: 'Add screen', keys: 'F', run: () => run('add-frame') },
    {
      kind: 'item',
      label: 'Draw a screen here',
      disabled: !!draw.why,
      ...(draw.why && { hint: draw.why }),
      run: draw.run,
    },
    { kind: 'item', label: 'Add draft', keys: 'D', run: () => run('add-draft') },
    { kind: 'item', label: 'Add note', keys: 'N', run: () => run('add-note') },
    { kind: 'item', label: 'Add heading', keys: '⇧H', run: () => run('add-heading') },
    { kind: 'item', label: 'Add doc', keys: '⇧N', run: () => run('add-doc') },
    SEPARATOR,
    {
      kind: 'item',
      label: 'Paste',
      keys: '⌘V',
      disabled: !!paste.why,
      ...(paste.why && { hint: paste.why }),
      run: paste.run,
    },
    SEPARATOR,
    { kind: 'item', label: 'Zoom to fit', keys: '⇧1', run: () => run('zoom-fit') },
  ] satisfies MenuEntry[];

/** Whether an entry can be moved onto and chosen. */
const isChoosable = (e: MenuEntry): boolean => e.kind !== 'separator' && e.kind !== 'heading' && !e.disabled;

/** A menu with its title as the first row, and a rule under it. */
export const titled = (title: string | null, entries: MenuEntry[]): MenuEntry[] =>
  title ? [{ kind: 'heading', label: title }, SEPARATOR, ...entries] : entries;

/** What the menu does for the element it was opened on: what the selection has, with it selected first. */
export interface ElementMenuActions {
  copyName: () => void;
  /** Absent when Claude can't be asked. */
  askClaude?: () => void;
  /** Absent where the canvas can't make one of it. */
  makeComponent?: () => void;
}

/** A screen's menu opened on an element of its page: the element's name and its own rows, then the menu as it is. */
export function withElement(element: ClickedElement, act: ElementMenuActions, entries: MenuEntry[]): MenuEntry[] {
  const about = elementLabel(shownText(element), element.tag, element.classes);
  return [
    { kind: 'heading', label: `Element · ${about}` },
    SEPARATOR,
    { kind: 'item', label: 'Copy name', about, run: act.copyName },
    { kind: 'item', label: 'Ask Claude', about, disabled: !act.askClaude, run: () => act.askClaude?.() },
    ...(act.makeComponent
      ? [{ kind: 'item' as const, label: 'Make a component…', about, run: act.makeComponent }]
      : []),
    SEPARATOR,
    ...entries,
  ];
}

/** The next choosable entry from `from` in `dir`, wrapping round; -1 when there's none. */
export function stepTo(entries: MenuEntry[], from: number, dir: 1 | -1): number {
  const n = entries.length;
  for (let i = 1; i <= n; i++) {
    const at = (((from + dir * i) % n) + n) % n;
    if (isChoosable(entries[at])) return at;
  }
  return -1;
}

/** The row current when a menu opens: its first for one opened from the keyboard, none for one a pointer opened. */
export const startRow = (entries: MenuEntry[], byKey: boolean): number => (byKey ? stepTo(entries, -1, 1) : -1);

/**
 * The row current once the pointer comes onto `row`: that one, unless the menu doesn't take the pointer yet (one a
 * screen just opened, which may have appeared under a pointer that never moved), when it stays `current`.
 */
export const pointedRow = (current: number, row: number, takesPointer: boolean): number =>
  takesPointer ? row : current;

export type MenuCommand =
  | { kind: 'move'; to: number }
  | { kind: 'choose' }
  | { kind: 'open-sub' }
  | { kind: 'close'; all: boolean };

/** What a key does in a menu with the entry at `active` current. Null: nothing, and the key goes no further either. */
export function menuKey(key: string, entries: MenuEntry[], active: number, nested: boolean): MenuCommand | null {
  const current = entries[active];
  switch (key) {
    case 'ArrowDown':
      return { kind: 'move', to: stepTo(entries, active, 1) };
    case 'ArrowUp':
      return { kind: 'move', to: stepTo(entries, Math.max(active, 0), -1) };
    case 'Home':
      return { kind: 'move', to: stepTo(entries, -1, 1) };
    case 'End':
      return { kind: 'move', to: stepTo(entries, 0, -1) };
    case 'Enter':
    case ' ':
      return current && isChoosable(current) ? { kind: current.kind === 'submenu' ? 'open-sub' : 'choose' } : null;
    case 'ArrowRight':
      return current?.kind === 'submenu' && !current.disabled ? { kind: 'open-sub' } : null;
    case 'ArrowLeft':
      return nested ? { kind: 'close', all: false } : null;
    case 'Escape':
      return { kind: 'close', all: !nested };
    case 'Tab':
      return { kind: 'close', all: true };
    default:
      return null;
  }
}

const EDGE = 8;

/** Kept between the window's edge and `max`, or at the edge when it's bigger than the window. */
const within = (v: number, max: number) => Math.max(EDGE, Math.min(v, max));

/** Where a menu this size goes for a press at x, y: there, or moved in so the whole of it is inside the window. */
export function placeMenu(
  at: { x: number; y: number },
  size: { width: number; height: number },
  room: { width: number; height: number },
): { left: number; top: number } {
  const left = at.x + size.width + EDGE > room.width ? at.x - size.width : at.x;
  return { left: within(left, room.width - size.width - EDGE), top: within(at.y, room.height - size.height - EDGE) };
}

/** Where a submenu goes beside its row: to the right, or the left when the right has no room; kept inside the window. */
export function placeSubmenu(
  row: { left: number; right: number; top: number },
  size: { width: number; height: number },
  room: { width: number; height: number },
): { left: number; top: number } {
  const left = row.right + size.width + EDGE > room.width ? Math.max(EDGE, row.left - size.width) : row.right;
  const top = Math.max(EDGE, Math.min(row.top, room.height - size.height - EDGE));
  return { left, top };
}

/** The item a right-click was on: a thing on the board, the board itself (null), or undefined for the browser's menu. */
export function menuTarget(target: EventTarget | null, stage: Element): CanvasItem | null | undefined {
  if (!(target instanceof Element) || isTyping(target)) return undefined;
  const line = target.closest('[data-connector]')?.getAttribute('data-connector');
  if (line) return { kind: 'connector', id: line };
  // A screen's bottom edge is drawn beside it (FrameEdge.tsx), and is the screen's too.
  const item = target.closest('[data-canvas-item], [data-canvas-edge]');
  const [kind, id] =
    (item?.getAttribute('data-canvas-item') ?? item?.getAttribute('data-canvas-edge'))?.split(':') ?? [];
  if ((kind === 'frame' || kind === 'note' || kind === 'doc' || kind === 'heading') && id) return { kind, id };
  const world = stage.querySelector(':scope > .world');
  return target === stage || target === world ? null : undefined;
}

/** The menu for what's selected, opened from the keyboard: at its top left on screen, or the middle of the board. */
export function selectionMenuAt(
  selection: Selection | null,
  board: Board,
  sizes: Record<string, Size>,
  view: View,
  stage: { left: number; top: number; width: number; height: number },
): MenuAt {
  const item: CanvasItem | null =
    selection?.kind === 'element' ? { kind: 'frame', id: selection.frameId } : (selection ?? null);
  const box = item && selectionBox(item, board, sizes);
  if (!item || !box)
    return { item: null, byKey: true, x: stage.left + stage.width / 2, y: stage.top + stage.height / 2 };
  const x = stage.left + view.x + box.x * view.z;
  const y = stage.top + view.y + box.y * view.z;
  // A thing partly off screen still gets its menu on screen.
  return {
    item,
    byKey: true,
    x: Math.min(Math.max(x, stage.left), stage.left + stage.width),
    y: Math.min(Math.max(y, stage.top), stage.top + stage.height),
  };
}

/** A point in a screen's page, in window px, kept on the screen: the iframe's box is already where the camera put it. */
export const pagePointInWindow = (
  frame: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
  z: number,
) => ({
  x: Math.min(Math.max(frame.left + x * z, frame.left), frame.left + frame.width),
  y: Math.min(Math.max(frame.top + y * z, frame.top), frame.top + frame.height),
});
