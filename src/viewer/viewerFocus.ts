// Which screen the published board has chosen, so a plain wheel scrolls in it rather than panning the board: the one
// open in Look, else the one an element was picked in with Inspect or Comment. Every other screen pans, though
// Inspect and Comment hand the pointer to each linked screen. The screens are told with `set-focus`, as the canvas
// tells its own (src/shell/useScreenFocus.ts).

import type { SelectedElement } from './viewerState.ts';

/** The chosen screen: the open one, else the one holding the picked element. A saved picture has no page to scroll. */
export const chosenScreen = (open: string | null, element: SelectedElement | null): string | null =>
  open ?? (element?.from === 'inspector' ? element.screen : null);

/** Telling the screens which one is chosen: the last one told hears it's let go. */
export class ScreenChoice {
  private told: string | null = null;

  /** Says so to the chosen one every time, since a page that reloaded starts unchosen. */
  tell(chosen: string | null, send: (screen: string, focused: boolean) => void): void {
    if (this.told && this.told !== chosen) send(this.told, false);
    if (chosen) send(chosen, true);
    this.told = chosen;
  }
}
