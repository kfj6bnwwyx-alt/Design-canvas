import type { Edit } from '../src/shared/edit.ts';
import { NotCovered } from './privateCover.ts';
import type { FoundRect } from './screenshot.ts';

/** Where Claude reads an edit's picture, by reference: the edit carries this, not the picture. */
export const pictureUri = (id: string): string => `canvas://edits/${id}/picture`;

/** Pictures kept at once, the oldest going first. */
const KEEP = 100;
/** A picture past this isn't kept: an element's picture should be small, and it stays in memory. */
export const MAX_PICTURE_BYTES = 2_000_000;
/** The most of an element a picture shows, in CSS px: a whole-page wrapper is no help in a small picture. */
const MAX_SIDE = 1200;
const MARGIN = 8;

/** The area of a page to take a picture of, with a little around the element, or null when it has no size to show. */
export function pictureClip(rect: FoundRect | null): FoundRect | null {
  if (!rect || !(rect.width >= 1) || !(rect.height >= 1)) return null;
  const x = Math.max(0, rect.x - MARGIN);
  const y = Math.max(0, rect.y - MARGIN);
  return {
    x,
    y,
    width: Math.min(MAX_SIDE, rect.width + (rect.x - x) + MARGIN),
    height: Math.min(MAX_SIDE, rect.height + (rect.y - y) + MARGIN),
  };
}

/** A picture of the element at `selector` on `page`, or null when it can't be had (no browser, not on the page). */
type TakePicture = (page: string, selector: string) => Promise<Buffer | null>;

/**
 * Pictures of the elements edits are about, taken after the send and kept in memory by edit id: what the page shows
 * now, before the change. Sending never waits for one, and Claude reads it by reference when it is there
 * (`canvas://edits/{id}/picture`), so a missing browser costs nothing but the picture.
 */
export class EditPictures {
  private readonly pictures = new Map<string, Buffer>();
  private queue: Promise<void> = Promise.resolve();
  /** Why an edit has no picture, where that is for what is private on its page. */
  private readonly whys = new Map<string, string>();
  private taker: TakePicture | null = null;
  private said = false;

  /** How pictures are taken, once the canvas knows where the app is. Until then none are. */
  setTaker(take: TakePicture | null): void {
    this.taker = take;
  }

  get(id: string): Buffer | undefined {
    return this.pictures.get(id);
  }

  has(id: string): boolean {
    return this.pictures.has(id);
  }

  why(id: string): string | undefined {
    return this.whys.get(id);
  }

  /** The edit was sent (again): any picture of it is old, and a new one is taken in the background. */
  request(edit: Edit): void {
    this.drop(edit.id);
    const take = this.taker;
    // A token has no element to show.
    if (!take || !edit.element) return;
    const { page, selector } = edit.element;
    this.queue = this.queue.then(() => this.fetch(take, edit.id, page, selector));
  }

  drop(id: string): void {
    this.pictures.delete(id);
    this.whys.delete(id);
  }

  /** Resolves once every picture asked for so far has been taken or given up on (for tests). */
  flushed(): Promise<void> {
    return this.queue;
  }

  private async fetch(take: TakePicture, id: string, page: string, selector: string): Promise<void> {
    try {
      const png = await take(page, selector);
      if (png && png.length <= MAX_PICTURE_BYTES) this.keep(id, png);
    } catch (err) {
      if (err instanceof NotCovered) this.whys.set(id, err.message);
      if (!this.said) console.error(`canvas: no pictures of edited elements: ${(err as Error).message}`);
      this.said = true;
    }
  }

  private keep(id: string, png: Buffer): void {
    this.pictures.set(id, png);
    for (const old of this.pictures.keys()) {
      if (this.pictures.size <= KEEP) break;
      this.pictures.delete(old);
    }
  }
}
