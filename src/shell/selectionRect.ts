// Where the picked element is now. Its page scrolls under it with nothing picked or changed, so the inspector sends its
// box alone (`selected-rect`), and only what stands by the element (BoardOverlays.tsx) draws again for it.
import type { Rect } from '../shared/protocol.ts';
import type { Selection } from './selection.ts';

export interface SelectionRect {
  frameId: string;
  id: string;
  rect: Rect;
  /** How often a scroll, of its page or a box in it, has moved this element (rectTelling.ts). */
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

  /** The picked element's box from its snapshot. */
  measured(frameId: string, id: string, rect: Rect): void {
    this.hold(frameId, id, rect, this.of(frameId, id)?.scrolls ?? 0);
  }

  /** Its box alone, as the page moved it: taken only for the element measured, and only when it differs. */
  moved(frameId: string, id: string, rect: Rect, scrolled: boolean): void {
    const was = this.of(frameId, id);
    if (!was || sameRect(was.rect, rect)) return;
    this.hold(frameId, id, rect, was.scrolls + (scrolled ? 1 : 0));
  }

  /** The screen left the board, and its element with it. */
  forget(frameId: string): void {
    if (this.held?.frameId !== frameId) return;
    this.held = null;
    this.changed();
  }

  private of(frameId: string, id: string): SelectionRect | null {
    return this.held?.frameId === frameId && this.held.id === id ? this.held : null;
  }

  private hold(frameId: string, id: string, rect: Rect, scrolls: number): void {
    this.held = { frameId, id, rect, scrolls };
    this.changed();
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export const selectionRects = new SelectionRectStore();

/** The selection with its element where it is now. One picked on a snapshot stays as it was: snapshots don't say. */
export function withRect(selection: Selection | null, live: SelectionRect | null): Selection | null {
  if (selection?.kind !== 'element' || selection.snapshot || !live) return selection;
  if (live.frameId !== selection.frameId || live.id !== selection.el.id) return selection;
  return { ...selection, el: { ...selection.el, rect: live.rect } };
}
