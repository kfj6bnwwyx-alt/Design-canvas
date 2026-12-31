// The board's copy and paste from the right-click menu, through the system clipboard as ⌘C and ⌘V go through it
// (clipboardEvents.ts), so a thing copied from the menu pastes in another tab. The menu has no `copy` or `paste` event
// to use, so it asks the browser's clipboard API, which a browser may refuse or ask about. Nothing here shows an error:
// where the API is missing or says no, the tab's own memory (boardClipboard.ts) is all there is, as it was before. The
// clipboard is read only when the person clicks Paste, never otherwise, since a read can raise the browser's prompt.

import type { CanvasItem } from '../model/board.ts';
import { boardClipboard, type Clip, NOTHING_COPIED } from './boardClipboard.ts';
import { type ClipRead, clipFromHtml, clipHtml, clipPayload, readClipPayload } from './clipTransfer.ts';

const HTML = 'text/html';

const blob = (type: string, text: string) => new Blob([text], { type });

/** Put a copy on the system clipboard beside plain text; false where the browser can't or won't. */
export async function writeSystemClip(clip: Clip, project: string | null): Promise<boolean> {
  try {
    const { json, text } = clipPayload(clip, project);
    const item = new ClipboardItem({
      'text/plain': blob('text/plain', text),
      [HTML]: blob(HTML, clipHtml(json, text)),
    });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

/** What the system clipboard holds of ours; null when nothing, or when the browser refuses. Call it from a click. */
export async function readSystemClip(project: string | null): Promise<ClipRead> {
  try {
    for (const item of await navigator.clipboard.read()) {
      if (!item.types.includes(HTML)) continue;
      const json = clipFromHtml(await (await item.getType(HTML)).text());
      if (json) return readClipPayload(json, project);
    }
  } catch {
    // Refused, or no clipboard API: the tab's own memory it is.
  }
  return null;
}

export interface MenuClipboardParts {
  /** The board's own copy and paste (boardAdding.ts). */
  copy: (item: CanvasItem) => void;
  paste: (at?: { x: number; y: number }) => void;
  project: () => string | null;
  tell: (text: string) => void;
}

/** The menu's Copy: the tab's memory first, so it works with the clipboard refused, then the system clipboard. */
export function menuCopy(parts: MenuClipboardParts, item: CanvasItem): void {
  const at = Date.now();
  parts.copy(item);
  const clip = boardClipboard.get();
  if (!clip) return;
  void writeSystemClip(clip, parts.project()).then((written) => {
    if (!written) boardClipboard.onlyHere(at);
  });
}

/**
 * The menu's Paste: what the system clipboard holds of ours if it answers, else what this tab copied; also what it
 * copied if the clipboard's copy is older than one the browser refused to write.
 */
export async function menuPaste(parts: MenuClipboardParts, at?: { x: number; y: number }): Promise<void> {
  const found = await readSystemClip(parts.project());
  const read = found && !boardClipboard.outdates(found.at) ? found : null;
  if (read && 'refused' in read) return parts.tell(read.refused);
  if (read) boardClipboard.set(read.clip);
  if (!boardClipboard.get()) return parts.tell(NOTHING_COPIED);
  parts.paste(at);
}
