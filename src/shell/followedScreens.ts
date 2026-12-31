// Which screens something on the board follows into the page: a comment's pin on an element of it, or a line's end on
// one. A resting one keeps its snapshot's frame however far out of view it is and however heavy its page
// (farFrames.ts), since that is what says where the pin or the line's end sits. A comment on a screen or on the board
// is placed from the board alone.

import type { Connector, FrameModel } from '../model/board.ts';
import { endRefsFor } from '../model/lineEnds.ts';
import type { Thread } from '../shared/comment.ts';
import { pinRefsFor } from './pins.ts';

type Listener = () => void;

/** The screens with a pin or a line's end to find: what their inspectors are told to follow (usePinTracking.ts). */
export const screensFollowed = (
  frames: FrameModel[],
  threads: Thread[],
  connectors: Connector[],
  openId: string | null = null,
): string[] =>
  frames
    .filter((f) => pinRefsFor(threads, f, openId).length > 0 || endRefsFor(connectors, f).length > 0)
    .map((f) => f.id);

export class FollowedScreens {
  private ids: ReadonlySet<string> = new Set();
  private readonly listeners = new Set<Listener>();

  has(frameId: string): boolean {
    return this.ids.has(frameId);
  }

  set(frameIds: readonly string[]): void {
    if (frameIds.length === this.ids.size && frameIds.every((id) => this.ids.has(id))) return;
    this.ids = new Set(frameIds);
    for (const l of [...this.listeners]) l();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

/** The shell's own. */
export const followedScreens = new FollowedScreens();
