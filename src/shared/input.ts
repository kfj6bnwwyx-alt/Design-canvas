// Canvas keyboard and wheel conventions, following Figma. Shared by the shell
// and the inspector so a shortcut behaves the same wherever focus is.

export type Action =
  | 'tool-inspect'
  | 'tool-hand'
  | 'tool-interact'
  | 'tool-comment'
  | 'tool-connect'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-100'
  | 'zoom-fit'
  | 'zoom-selection'
  | 'deselect'
  | 'select-parent'
  | 'select-child'
  | 'toggle-ui'
  | 'add-frame'
  | 'add-draft'
  | 'add-note'
  | 'add-doc'
  | 'undo'
  | 'redo'
  | 'delete'
  | 'tidy-up'
  | 'copy-name'
  | 'help';

export interface KeyLike {
  key: string;
  code: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** The shortcut list, for the help overlay. `⌘` reads as Ctrl off macOS. */
export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'V', label: 'Inspect tool' },
  { keys: 'H', label: 'Hand tool' },
  { keys: 'I', label: 'Interact with the page' },
  { keys: 'C', label: 'Comment: click an element, a screen or the canvas' },
  { keys: '⌘↵', label: 'Post a comment or reply' },
  { keys: 'L', label: 'Connector: drag from one thing to another' },
  { keys: 'F', label: 'Add a screen (frame)' },
  { keys: 'N', label: 'Add a note' },
  { keys: '⇧N', label: 'Add a doc, a page of Markdown' },
  { keys: '⌘B', label: 'Bold, while writing a note' },
  { keys: 'Drag a frame’s name', label: 'Move the frame' },
  { keys: '⌘Z / ⇧⌘Z', label: 'Undo / redo' },
  { keys: 'Double-click', label: 'Change text in a draft' },
  { keys: '⌫', label: 'Delete the selected screen, note or line' },
  { keys: '⌃⌥T', label: 'Tidy up frames' },
  { keys: 'Space + drag', label: 'Pan' },
  { keys: 'Middle-drag', label: 'Pan' },
  { keys: 'Scroll', label: 'Pan (Shift: sideways)' },
  { keys: '⌘ + scroll / pinch', label: 'Zoom' },
  { keys: '⌘ + / ⌘ −', label: 'Zoom in / out' },
  { keys: '⇧0', label: 'Zoom to 100%' },
  { keys: '⇧1', label: 'Zoom to fit' },
  { keys: '⇧2', label: 'Zoom to selection' },
  { keys: 'Esc', label: 'Clear selection' },
  { keys: '⇧↵ / ↵', label: 'Select parent / child' },
  { keys: '⌘ \\', label: 'Show / hide UI' },
  { keys: '⇧C', label: 'Copy the selection’s name (to point Claude at it)' },
  { keys: '?', label: 'Keyboard shortcuts' },
];

/** With ⌘ or Ctrl. */
function commandShortcut(e: KeyLike): Action | null {
  if (e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (e.code === 'KeyY' && !e.shiftKey) return 'redo';
  if (e.shiftKey) return null;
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
};

/** On their own, by what the key says. */
const PLAIN_KEYS: Record<string, Action> = {
  v: 'tool-inspect',
  h: 'tool-hand',
  i: 'tool-interact',
  c: 'tool-comment',
  l: 'tool-connect',
  f: 'add-frame',
  d: 'add-draft',
  n: 'add-note',
  backspace: 'delete',
  delete: 'delete',
  '=': 'zoom-in',
  '+': 'zoom-in',
  '-': 'zoom-out',
  escape: 'deselect',
  enter: 'select-child',
};

const from = (table: Record<string, Action>, key: string) => (Object.hasOwn(table, key) ? table[key] : null);

export function matchShortcut(e: KeyLike): Action | null {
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
    // Undoing typing belongs to the field, unless it applies values as they change and has no typing to undo.
    return (e.code === 'KeyZ' || e.code === 'KeyY') && !(target as HTMLElement).dataset.canvasUndo;
  }
  return target instanceof HTMLElement && target.tagName === 'BUTTON' && (e.code === 'Space' || e.key === 'Enter');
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
