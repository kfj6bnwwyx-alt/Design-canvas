// The tools on a published board and what each means for a screen. Look uses screens as they are; Inspect and Comment
// hand the pointer to screens whose inspector is linked and keep the rest behind a shield, which answers a click on
// its own: why it can't be inspected, or a spot on it to comment on. A saved picture with a file of elements is
// pointed at through its shield: the board finds the element under the pointer.

import type { InspectMode } from '../shared/protocol.ts';
import type { ScreenSource } from '../shared/published.ts';
import { canOpen } from './openScreen.ts';
import type { ViewerTool } from './viewerState.ts';

/**
 * What a click on a screen's shield does: open it to use, say why it can't be inspected, start a comment on it, or, on
 * a picture with elements, inspect (`pick`) or comment on (`pick-comment`) the element under the pointer.
 */
export type ShieldKind = 'open' | 'why' | 'comment' | 'pick' | 'pick-comment';

/** Whether a shield finds elements under the pointer. */
export const picks = (kind: ShieldKind | null): boolean => kind === 'pick' || kind === 'pick-comment';

const MODES: Record<ViewerTool, InspectMode> = { look: 'interact', inspect: 'inspect', comment: 'comment' };

/** The mode a linked screen's inspector is in under a tool. Look leaves the page to itself. */
export const modeFor = (tool: ViewerTool): InspectMode => MODES[tool];

/**
 * The shield over a screen, if it has one: what a click on it does. `recorded` is false once a picture's file of
 * elements turned out unusable, which makes it an ordinary picture.
 */
export function shieldFor(
  tool: ViewerTool,
  source: ScreenSource | undefined,
  isLinked: boolean,
  open: boolean,
  recorded?: boolean,
): ShieldKind | null {
  if (tool === 'look') return canOpen(source) && !open ? 'open' : null;
  if (isLinked) return null;
  if (source?.kind === 'image' && source.elements && recorded !== false) {
    return tool === 'inspect' ? 'pick' : 'pick-comment';
  }
  return tool === 'inspect' ? 'why' : 'comment';
}

/**
 * Why a screen can't be inspected, in a sentence. `recorded` is as for `shieldFor`. `loading` is for a live page that
 * hasn't finished loading, or has just loaded: its inspector may still say hello, so it can't be said to have none.
 */
export function whyNotInspectable(source: ScreenSource | undefined, recorded?: boolean, loading?: boolean): string {
  switch (source?.kind) {
    case 'image':
      if (source.elements && recorded === false) {
        return 'This picture has nothing recorded to inspect: its list of elements is missing or can’t be read.';
      }
      return 'This is a picture of the page, saved when the board was published. Pictures can’t be inspected yet.';
    case 'live':
      if (loading)
        return 'This live page is still loading, so its inspector hasn’t answered yet. Try again in a moment.';
      return 'This live page doesn’t carry the board’s inspector script, so it can be looked at but not inspected.';
    case 'draft':
      return 'This draft’s inspector hasn’t started. Try reloading the board.';
    default:
      return 'Nothing was published for this screen, so there’s nothing to inspect.';
  }
}

/** Why Comment is off, or null when it's on. */
export const commentOff = (issues: string | undefined): string | null =>
  issues ? null : 'This board has no GitHub repository to send comments to.';

/** The tool to fall back to when the one asked for isn't offered. */
export const toolOffered = (tool: ViewerTool, issues: string | undefined): ViewerTool =>
  tool === 'comment' && commentOff(issues) ? 'look' : tool;
