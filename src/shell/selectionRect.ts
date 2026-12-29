// Where the picked element is now. Its page scrolls under it with nothing picked or changed, so the inspector sends its
// box alone (`selected-rect`), and only what stands by the element (BoardOverlays.tsx) draws again for it.
import type { Rect } from '../shared/protocol.ts';
import type { Selection } from './selection.ts';

export interface SelectionRect {
  frameId: string;
  id: string;
  rect: Rect;
  /** How often this element has moved at one size with no one having said why: its page scrolling, as a rule. */
  scrolls: number;
}

export class SelectionRectStore {
  private held: SelectionRect | null = null;
  private readonly listeners = new Set<() => void>();

  get = (): SelectionRect | null => this.held;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A whole snapshot of the element came: its box is the newest. */
  measured(frameId: string, id: string, rect: Rect): void {
    this.hold(frameId, id, rect, false);
  }

  /** Its box alone came: the page moved it, or it changed by itself. */
  moved(frameId: string, id: string, rect: Rect): void {
    this.hold(frameId, id, rect, true);
  }

  private hold(frameId: string, id: string, rect: Rect, alone: boolean): void {
    const was = this.held?.frameId === frameId && this.held.id === id ? this.held : null;
    const scrolled = alone && !!was && was.rect.width === rect.width && was.rect.height === rect.height;
    this.held = { frameId, id, rect, scrolls: (was?.scrolls ?? 0) + (scrolled ? 1 : 0) };
    for (const listener of this.listeners) listener();
  }
}

export const selectionRects = new SelectionRectStore();

/** The selection with its element where it is now. One picked on a snapshot stays as it was: snapshots don't say. */
export function withRect(selection: Selection | null, live: SelectionRect | null): Selection | null {
  if (selection?.kind !== 'element' || selection.snapshot || !live) return selection;
  if (live.frameId !== selection.frameId || live.id !== selection.el.id) return selection;
  return { ...selection, el: { ...selection.el, rect: live.rect } };
}
