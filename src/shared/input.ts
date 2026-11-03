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

export function matchShortcut(e: KeyLike): Action | null {
  if (e.altKey) return e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyT' ? 'tidy-up' : null;
  if (e.metaKey || e.ctrlKey) {
    if (e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
    if (e.code === 'KeyY' && !e.shiftKey) return 'redo';
    if (e.shiftKey) return null;
    if (e.code === 'Equal' || e.key === '=' || e.key === '+') return 'zoom-in';
    if (e.code === 'Minus' || e.key === '-') return 'zoom-out';
    if (e.code === 'Backslash' || e.key === '\\') return 'toggle-ui';
    return null;
  }
  // `?` is Shift + / on US layouts but not everywhere; trust the character.
  if (e.key === '?') return 'help';
  if (e.shiftKey) {
    switch (e.code) {
      case 'Digit0':
        return 'zoom-100';
      case 'Digit1':
        return 'zoom-fit';
      case 'Digit2':
        return 'zoom-selection';
      case 'Enter':
        return 'select-parent';
      case 'Slash':
        return 'help';
      case 'KeyC':
        return 'copy-name';
    }
    return e.key === '+' ? 'zoom-in' : null;
  }
  switch (e.key.toLowerCase()) {
    case 'v':
      return 'tool-inspect';
    case 'h':
      return 'tool-hand';
    case 'i':
      return 'tool-interact';
    case 'c':
      return 'tool-comment';
    case 'l':
      return 'tool-connect';
    case 'f':
      return 'add-frame';
    case 'd':
      return 'add-draft';
    case 'n':
      return 'add-note';
    case 'backspace':
    case 'delete':
      return 'delete';
    case '=':
    case '+':
      return 'zoom-in';
    case '-':
      return 'zoom-out';
    case 'escape':
      return 'deselect';
    case 'enter':
      return 'select-child';
  }
  return null;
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
