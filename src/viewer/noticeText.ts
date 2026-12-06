// What a screen's notice says now. A "can't be inspected" notice on a live screen follows the screen: it says the page
// is still loading until the page is known to have loaded with no inspector, and goes once its inspector has said hello.

import type { ScreenSource } from '../shared/published.ts';
import { whyNotInspectable } from './tools.ts';

export interface Notice {
  screen: string;
  text: string;
  /** Asked by a click on a screen that can't be inspected, so it follows the screen's state. */
  why?: boolean;
}

export interface ScreenState {
  linked: boolean;
  /** Loaded, and no inspector said hello. */
  bare: boolean;
  source: ScreenSource | undefined;
  recorded?: boolean;
}

/** The text to show for a notice, or null when it no longer applies. */
export function noticeText(notice: Notice, state: ScreenState): string | null {
  if (!notice.why) return notice.text;
  if (state.linked) return null;
  return whyNotInspectable(state.source, state.recorded, !state.bare);
}
