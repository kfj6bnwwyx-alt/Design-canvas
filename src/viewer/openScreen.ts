// Which screen is open for use. A framed page swallows the wheel and the pointer, so every screen sits behind a shield
// until it's opened, and one at a time is open.

import type { ScreenSource } from '../shared/published.ts';

/** A picture or a placeholder has nothing to use. */
export const canOpen = (source: ScreenSource | undefined): boolean =>
  source?.kind === 'live' || source?.kind === 'draft';

/** The screen open after someone asks to open `id`: that one if there's anything in it to use, else what was open. */
export const openAfterAsking = (open: string | null, id: string, source: ScreenSource | undefined): string | null =>
  canOpen(source) ? id : open;

/** The screen open after a press on `pressed` (the id of the screen it was in, or null for outside any): the open one stays for a press in it. */
export const openAfterPress = (open: string | null, pressed: string | null): string | null =>
  open !== null && pressed === open ? open : null;
