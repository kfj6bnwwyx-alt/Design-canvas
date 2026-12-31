// ⌘C and ⌘V on the board, through the browser's own `copy` and `paste` events: the keys write and read the system
// clipboard in our format (clipTransfer.ts) so a copy reaches another tab or survives a reload. They are the board's
// only when the focus is on the board; in a field, or in a screen's page (whose events never come here), they stay
// the field's and the page's.

import type { CanvasItem } from '../model/board.ts';
import { isTyping } from '../shared/input.ts';
import { boardClipboard, type Clip, canCopy } from './boardClipboard.ts';
import { CLIP_TYPE, clipFromHtml, clipHtml, clipPayload, readClipPayload } from './clipTransfer.ts';

export interface ClipboardBoard {
  /** The thing chosen on the board, if one is. */
  selected: () => CanvasItem | null;
  /** Copy the chosen thing to the board's own clipboard. */
  copy: () => void;
  /** Paste what the board's own clipboard holds. */
  paste: () => void;
  /** Say something over the board. */
  tell: (text: string) => void;
  /** The canvas's mark of this project, never a path; null until it is known. */
  project: () => string | null;
  /** Whether a dialog open over the board has the keys. */
  behindDialog: (target: EventTarget | null) => boolean;
}

/** Whether a copy or paste is the board's: not typed into a field, not behind a dialog, not text someone selected. */
function boardsOwn(e: ClipboardEvent, board: ClipboardBoard, withSelection: boolean): boolean {
  if (isTyping(e.target) || board.behindDialog(e.target)) return false;
  return !(withSelection && window.getSelection()?.toString());
}

/** A copy of the chosen screen, note or heading, also put on the system clipboard. Anything else is left to the browser. */
export function onCopy(e: ClipboardEvent, board: ClipboardBoard): void {
  if (!e.clipboardData || !boardsOwn(e, board, true)) return;
  const item = board.selected();
  if (!canCopy(item)) return;
  board.copy();
  const clip = boardClipboard.get();
  if (!clip) return;
  const { json, text } = clipPayload(clip, board.project());
  e.clipboardData.setData(CLIP_TYPE, json);
  e.clipboardData.setData('text/plain', text);
  e.clipboardData.setData('text/html', clipHtml(json, text));
  e.preventDefault();
}

/** What a paste puts in the board's clipboard first: what the system clipboard carries of ours, or nothing. */
function pasted(e: ClipboardEvent, board: ClipboardBoard): Clip | string | null {
  const data = e.clipboardData;
  // Our own part if the browser gave it, else the copy carried in the html part (a menu copy writes only that).
  const json = data?.getData(CLIP_TYPE) || clipFromHtml(data?.getData('text/html') ?? '');
  const read = readClipPayload(json, board.project());
  if (!read || boardClipboard.outdates(read.at)) return null;
  return 'refused' in read ? read.refused : read.clip;
}

/**
 * Paste. A copy of ours on the system clipboard is pasted, from another tab or before a reload; a screen copied in another
 * project's canvas is refused with a line. With anything else there (ordinary text), or a copy older than one the menu
 * couldn't write there, it does what it always did: pastes what this tab copied, if it did.
 */
export function onPaste(e: ClipboardEvent, board: ClipboardBoard): void {
  if (!boardsOwn(e, board, false)) return;
  const found = pasted(e, board);
  e.preventDefault();
  if (typeof found === 'string') {
    board.tell(found);
    return;
  }
  if (found) boardClipboard.set(found);
  board.paste();
}
