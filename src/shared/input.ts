// Canvas keyboard and wheel conventions, following Figma. Shared by the shell
// and the inspector so a shortcut behaves the same wherever focus is.

export type Action =
  | 'tool-inspect'
  | 'tool-hand'
  | 'tool-interact'
  | 'tool-comment'
  | 'tool-connect'
  | 'tool-draw'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-100'
  | 'zoom-fit'
  | 'zoom-selection'
  | 'deselect'
  | 'select-parent'
  | 'select-child'
  | 'toggle-ui'
  | 'toggle-outline'
  | 'step-through'
  | 'add-frame'
  | 'add-draft'
  | 'add-note'
  | 'add-heading'
  | 'add-doc'
  | 'undo'
  | 'redo'
  | 'delete'
  | 'tidy-up'
  | 'copy-name'
  | 'duplicate'
  | 'copy'
  | 'paste'
  | 'context-menu'
  | 'help';

/** What a held key does once: each repeat would add another copy, open the menu again, or open and close a mode. */
const ONCE_PER_PRESS: ReadonlySet<Action> = new Set<Action>(['duplicate', 'paste', 'context-menu', 'step-through']);
export const runsOnRepeat = (action: Action): boolean => !ONCE_PER_PRESS.has(action);

/**
 * Keys the board has that the published viewer doesn't: its screens leave them to the page, as they did before the
 * board had them (src/inspector/view.ts).
 */
export const BOARD_ONLY_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  'duplicate',
  'copy',
  'paste',
  'context-menu',
  'toggle-outline',
  'step-through',
  'tool-draw',
]);

/**
 * Keys a page keeps for itself, though the board has them: ⌘C and ⌘V copy and paste the page's own text, so a screen's
 * inspector never takes them. They are the board's only while focus is on the board.
 */
export const PAGE_ACTIONS: ReadonlySet<Action> = new Set<Action>(['copy', 'paste']);

export interface KeyLike {
  key: string;
  code: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

export interface Shortcut {
  keys: string;
  label: string;
}

/** The shortcuts by what they're for, in the order the help overlay lists them. `⌘` reads as Ctrl off macOS. */
export const SHORTCUT_GROUPS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: 'Tools',
    shortcuts: [
      { keys: 'V', label: 'Inspect tool' },
      { keys: 'H', label: 'Hand tool' },
      { keys: 'I', label: 'Interact with the page' },
      { keys: 'C', label: 'Comment: click an element, a screen or the canvas' },
      { keys: '⌘↵', label: 'Post a comment or reply' },
      { keys: 'L', label: 'Connector: drag from one thing to another' },
      { keys: 'R', label: 'Draw a screen: drag a rectangle on the board' },
    ],
  },
  {
    title: 'Add',
    shortcuts: [
      { keys: 'F', label: 'Add a screen' },
      { keys: 'D', label: 'Add a draft, a screen not in the app yet' },
      { keys: 'N', label: 'Add a note' },
      { keys: '⇧N', label: 'Add a doc, a page of Markdown' },
      { keys: '⇧H', label: 'Add a heading, a large label for a row or region of the board' },
    ],
  },
  {
    title: 'Selection',
    shortcuts: [
      { keys: 'Right-click, ⇧F10', label: 'Menu of what can be done to the selection' },
      { keys: '⇧↵ / ↵', label: 'Select parent / child' },
      { keys: '⇧C', label: 'Copy the selection’s name (to point Claude at it)' },
      { keys: 'Esc', label: 'Clear selection' },
    ],
  },
  {
    title: 'Edit',
    shortcuts: [
      { keys: '⌘Z / ⇧⌘Z', label: 'Undo / redo' },
      { keys: '⌘D', label: 'Duplicate the selected screen, note or heading' },
      { keys: '⌘C / ⌘V', label: 'Copy the selected screen, note or heading, and paste it (at the pointer)' },
      { keys: '⌫', label: 'Delete the selected screen, note, heading or line' },
      { keys: 'Drag a screen’s name', label: 'Move the screen' },
      { keys: '⌥ + drag', label: 'Move one screen of a set of sizes on its own' },
      { keys: '⌃⌥T', label: 'Tidy up screens' },
      { keys: 'Double-click', label: 'Change text in a draft' },
      { keys: '⌘B', label: 'Bold, while writing a note' },
    ],
  },
  {
    title: 'View',
    shortcuts: [
      { keys: 'Space + drag', label: 'Pan' },
      { keys: 'Middle-drag', label: 'Pan' },
      { keys: 'Scroll', label: 'Pan (Shift: sideways); inside a screen once it’s selected' },
      { keys: '⌘ + scroll / pinch', label: 'Zoom' },
      { keys: '⌘ + / ⌘ −', label: 'Zoom in / out' },
      { keys: '⇧0', label: 'Zoom to 100%' },
      { keys: '⇧1', label: 'Zoom to fit' },
      { keys: '⇧2', label: 'Zoom to selection' },
      { keys: '⌘ \\', label: 'Show / hide UI' },
      { keys: 'O', label: 'Open / close the outline and layers' },
      { keys: 'P', label: 'Step through the screens, one at a time' },
      { keys: '?', label: 'Keyboard shortcuts' },
    ],
  },
];

/** With ⌘ or Ctrl. */
function commandShortcut(e: KeyLike): Action | null {
  if (e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (e.code === 'KeyY' && !e.shiftKey) return 'redo';
  if (e.shiftKey) return null;
  if (e.code === 'KeyD') return 'duplicate';
  if (e.code === 'KeyC') return 'copy';
  if (e.code === 'KeyV') return 'paste';
  if (e.code === 'Equal' || e.key === '=' || e.key === '+') return 'zoom-in';
  if (e.code === 'Minus' || e.key === '-') return 'zoom-out';
  if (e.code === 'Backslash' || e.key === '\\') return 'toggle-ui';
  return null;
}

/** With Shift, by the key's place, since what it types varies by layout. */
const SHIFT_KEYS: Record<string, Action> = {
  Digit0: 'zoom-100',
  Digit1: 'zoom-fit',
  Digit2: 'zoom-selection',
  Enter: 'select-parent',
  Slash: 'help',
  KeyC: 'copy-name',
  // A note's bigger sibling.
  KeyN: 'add-doc',
  // The big label: H alone is the hand.
  KeyH: 'add-heading',
};

/** On their own, by what the key says. */
const PLAIN_KEYS: Record<string, Action> = {
  v: 'tool-inspect',
  h: 'tool-hand',
  i: 'tool-interact',
  c: 'tool-comment',
  l: 'tool-connect',
  r: 'tool-draw',
  f: 'add-frame',
  d: 'add-draft',
  n: 'add-note',
  o: 'toggle-outline',
  p: 'step-through',
  backspace: 'delete',
  delete: 'delete',
  '=': 'zoom-in',
  '+': 'zoom-in',
  '-': 'zoom-out',
  escape: 'deselect',
  enter: 'select-child',
};

const from = (table: Record<string, Action>, key: string) => (Object.hasOwn(table, key) ? table[key] : null);

/** The menu key, or Shift+F10, as on Windows and Linux. */
const isMenuKey = (e: KeyLike) =>
  !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'ContextMenu' || (e.shiftKey && e.code === 'F10'));

export function matchShortcut(e: KeyLike): Action | null {
  if (isMenuKey(e)) return 'context-menu';
  if (e.altKey) return e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyT' ? 'tidy-up' : null;
  if (e.metaKey || e.ctrlKey) return commandShortcut(e);
  // `?` is Shift + / on US layouts but not everywhere; trust the character.
  if (e.key === '?') return 'help';
  if (e.shiftKey) return from(SHIFT_KEYS, e.code) ?? (e.key === '+' ? 'zoom-in' : null);
  return from(PLAIN_KEYS, e.key.toLowerCase());
}

export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/**
 * True when the key belongs to whatever has focus: typing (zoom and UI combos
 * still reach the canvas), or Space/Enter pressing a focused button.
 */
export function keyBelongsToTarget(target: EventTarget | null, e: KeyLike): boolean {
  if (isTyping(target)) {
    if (!(e.metaKey || e.ctrlKey)) return true;
    // Duplicating, copying and pasting are for the board's things, not what's being typed.
    if (e.code === 'KeyD' || e.code === 'KeyC' || e.code === 'KeyV') return true;
    // Undoing typing belongs to the field, unless it applies values as they change and has no typing to undo.
    return (e.code === 'KeyZ' || e.code === 'KeyY') && !(target as HTMLElement).dataset.canvasUndo;
  }
  return target instanceof HTMLElement && target.tagName === 'BUTTON' && (e.code === 'Space' || e.key === 'Enter');
}

/** What keeps its own keys whatever put the focus on a button in it: a menu, a dialog, a list of choices. */
const OWN_KEYS = '[role="menu"], [role="dialog"], [role="listbox"], form';

/**
 * Whether Enter on a focused button is the board's and not the button's: the button is one of the canvas's own that was
 * clicked with the pointer (`clicked`), which leaves the focus on it, and Enter then moves the selection instead of
 * pressing that button a second time. A button reached with the keyboard, or one in a menu or dialog, keeps its
 * Enter. For the canvas's own page only: a button in someone's app is theirs.
 */
export function enterAfterClick(target: EventTarget | null, e: KeyLike, clicked: boolean): boolean {
  if (!clicked || e.key !== 'Enter') return false;
  return target instanceof HTMLElement && target.tagName === 'BUTTON' && !target.closest(OWN_KEYS);
}

export interface Wheel {
  dx: number;
  dy: number;
  /** Pinch on a trackpad arrives as ctrl + wheel. */
  zoom: boolean;
}

/** Wheel deltas in px, with Shift turning a vertical mouse wheel sideways. */
export function normalizeWheel(e: {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): Wheel {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 800 : 1;
  let dx = e.deltaX * unit;
  let dy = e.deltaY * unit;
  const zoom = e.ctrlKey || e.metaKey;
  if (!zoom && e.shiftKey && dx === 0) [dx, dy] = [dy, 0];
  return { dx, dy, zoom };
}
