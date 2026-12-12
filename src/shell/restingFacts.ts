// What useResting.ts reads off the board before it asks resting.ts what to do: where a screen is relative to what's
// being looked at, which screen the pointer is resting on, and the times the page was opened with. Plain functions.

import type { Size } from './camera.ts';
import type { View } from './viewport.ts';

/** Whether any of a screen's box (in world px) is in the part of the board being looked at. */
export function boxInView(
  box: { x: number; y: number; width: number; height: number },
  view: View,
  stage: Size,
): boolean {
  const left = box.x * view.z + view.x;
  const top = box.y * view.z + view.y;
  return left < stage.width && top < stage.height && left + box.width * view.z > 0 && top + box.height * view.z > 0;
}

const FRAME_ITEM = /^frame:(.+)$/;

/** The screen an event's target is in (its name bar, its page's frame or its snapshot), if any. */
export function screenOfTarget(target: EventTarget | null): string | null {
  const item = (target as Element | null)?.closest?.('[data-canvas-item]')?.getAttribute('data-canvas-item') ?? '';
  return FRAME_ITEM.exec(item)?.[1] ?? null;
}

/** How long the pointer rests on a screen before it counts as being on it, in ms: a pointer passing over isn't. */
export const HOVER_WAKE = 250;

/**
 * The screen the pointer is resting on, and how long it has been there. Fed by the board's own pointer events, which
 * a page has no say in.
 */
export class ScreenHover {
  private id: string | null = null;
  private since = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly now: () => number = Date.now,
    /** Called once the pointer has rested on a screen for `HOVER_WAKE`. */
    private readonly rested: (frameId: string) => void = () => {},
    private readonly delay = HOVER_WAKE,
  ) {}

  /** The pointer came onto a screen, or off every screen (`null`). */
  over(frameId: string | null): void {
    if (frameId === this.id) return;
    clearTimeout(this.timer);
    this.id = frameId;
    this.since = this.now();
    if (frameId) this.timer = setTimeout(() => this.rested(frameId), this.delay);
  }

  /**
   * A screen's page (or its snapshot) says the pointer is on it, or has left: the board hears nothing from the pointer
   * inside a frame that takes it, so this is how a screen showing a snapshot that can be inspected is known to be pointed at.
   */
  pointerOn(frameId: string, on: boolean): void {
    if (on) this.over(frameId);
    else if (this.id === frameId) this.over(null);
  }

  /** The screen the pointer has rested on, if it has been there long enough. */
  resting(): string | null {
    return this.id && this.now() - this.since >= this.delay ? this.id : null;
  }

  /** Follow the pointer over the board's own document. Returns a way to stop. */
  watch(doc: Document = document): () => void {
    const onOver = (e: Event) => this.over(screenOfTarget(e.target));
    const onOut = (e: Event) => {
      // Out of the window altogether.
      if ((e as PointerEvent).relatedTarget === null) this.over(null);
    };
    doc.addEventListener('pointerover', onOver, true);
    doc.addEventListener('pointerout', onOut, true);
    return () => {
      doc.removeEventListener('pointerover', onOver, true);
      doc.removeEventListener('pointerout', onOut, true);
      clearTimeout(this.timer);
    };
  }
}

/**
 * The times resting waits for, which the page's address may shorten (`?rest-after=2000`, in ms) so a test needn't wait
 * for them: nothing in the interface says so.
 */
export function restTimes(search: string): { restAfter?: number; restAfterInView?: number } {
  const raw = new URLSearchParams(search).get('rest-after');
  const ms = raw === null || raw === '' ? Number.NaN : Number(raw);
  return Number.isFinite(ms) && ms >= 0 ? { restAfter: ms, restAfterInView: ms } : {};
}
