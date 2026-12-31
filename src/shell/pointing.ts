// The board pointing at an element in a screen with the end of a line: what the screen says is there, asked one
// question at a time, and what end that makes.

import type { AttachedEnd, FrameModel } from '../model/board.ts';
import { boxOn, shownPart } from '../model/lineEnds.ts';
import type { Point, Shape } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import { recordedUnder } from '../shared/privateSelectors.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** A point of a screen's page, in its client px. */
export interface Spot {
  frameId: string;
  x: number;
  y: number;
}

/** How the board asks a screen what's at a spot, and tells it the pointing is over. */
export interface Pointing {
  /** Null for the page itself, a screen with no inspector, or no answer in time. */
  at: (spot: Spot) => Promise<ElementSnapshot | null>;
  away: (frameId: string) => void;
}

/** How much of a screen, each way, an element may cover and still be something in it and not all of it. */
const MOST = 0.8;

/** Whether a box is the screen itself to whoever points at it: most of it both ways. */
export const wholeScreen = (box: Size, size: Size): boolean =>
  box.width >= size.width * MOST && box.height >= size.height * MOST;

/**
 * Whether a place in a screen is within `reach` of its edge: an end let go there is on the screen, by that side, as
 * it always was, and only further in is it on what the page has there.
 */
export function atEdge(shape: Shape, p: Point, reach: number): boolean {
  const inX = Math.min(p.x - shape.x, shape.x + shape.width - p.x);
  const inY = Math.min(p.y - shape.y, shape.y + shape.height - p.y);
  return Math.min(inX, inY) <= reach;
}

/** An end let go on an element of a screen, with its outline on the board; nothing when that's the screen itself. */
export function elementEndOn(
  frame: FrameModel,
  size: Size,
  element: ElementSnapshot | null,
): { end: AttachedEnd; box: Shape } | null {
  const shown = element && shownPart(element.rect, size);
  if (!element || !shown || wholeScreen(element.rect, size)) return null;
  const { page, selector, text, html } = element;
  return {
    end: { item: frame.id, element: { page, selector, text, html, ...recordedUnder(element) } },
    box: boxOn(frame, shown),
  };
}

/**
 * Follows where a line's end points. One question is out at a time, and the next is about wherever the end is by
 * then, so a screen is never asked faster than it answers.
 */
export class ElementPointer {
  private wanted: Spot | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly pointing: Pointing,
    /** An answer for where the end still is, or was when the screen was asked and hasn't left since. */
    private readonly found: (spot: Spot, element: ElementSnapshot | null) => void,
  ) {}

  /** The end is over this spot of a screen now, or (null) over none. */
  point(spot: Spot | null): void {
    const left = this.wanted && this.wanted.frameId !== spot?.frameId ? this.wanted.frameId : null;
    this.wanted = spot;
    if (left) this.pointing.away(left);
    if (spot && !this.running) this.running = this.run();
  }

  /** Once the last spot pointed at has its answer. */
  async settled(): Promise<void> {
    await this.running;
  }

  private async run(): Promise<void> {
    for (let spot = this.wanted; spot; ) {
      const element = await this.pointing.at(spot);
      const now: Spot | null = this.wanted;
      if (now?.frameId === spot.frameId) this.found(spot, element);
      spot = now === spot ? null : now;
    }
    this.running = null;
  }
}
