// A resting screen's saved page carries its large pictures drawn at the size they are shown (imageShrink.ts), which is
// soft once the board is zoomed past 100%. A resting screen looked at above that for a while is woken to take its
// snapshot again, its pictures drawn for the zoom, within the same bytes: once per page and width for a zoom step,
// a few at a time (as a refresh is, restingRefresh.ts). Back at 100% nothing is retaken.
// A screen never woken for it may save that page changed, at 100%, over the sharp copy: it's then asked for again.

import { pageKey } from '../shared/paths.ts';
import { type Candidate, REFRESH_AT_ONCE } from './resting.ts';
import type { Calm } from './restingRefresh.ts';

/** How long a screen is looked at above 100% before it's woken for it, in ms. */
export const SHARPEN_AFTER = 4000;
/**
 * How long a soft copy stands in a sharp one's place before its page is asked for again, in ms: longer than a refresh
 * takes to put it right by itself (snapshotChanges.ts), which it does at most once in a while.
 */
export const SOFT_AFTER = 15_000;
/** The least time between two such asks for one page and width, in ms: a page may change every time it loads. */
export const RESHARPEN_GAP = 5 * 60_000;
/** What says two screens share a snapshot. */
export const sharpKey = (page: string, width: number): string => `${width}\n${pageKey(page)}`;
/** The zooms pictures are drawn for; the board's own goes up to the next. */
const STEPS = [1.5, 2, 3];
/** Under this the board is as good as at 100%. */
const NEAR = 1.1;
/** The most px a picture is drawn at for one of the page's (imageShrink.ts). */
const MOST_DENSITY = 3;

/** The step for this zoom on a screen of this density: 1 where a sharper picture would not be seen or can't be made. */
export function zoomStep(zoom: number, density: number): number {
  if (!(zoom > NEAR) || density >= MOST_DENSITY) return 1;
  const step = STEPS.find((s) => s >= zoom - 0.001) ?? STEPS[STEPS.length - 1];
  // Past what pictures are drawn at, a higher step draws the same.
  return Math.min(step, STEPS.find((s) => s * density >= MOST_DENSITY) ?? step);
}

interface Look {
  zoom: number;
  /** The board's screen's device pixel ratio. */
  density: number;
  now: number;
  calm: Calm;
  /** What says two screens share a snapshot: their page and width. */
  keyOf: (c: Candidate) => string;
}

export class Sharpener {
  private since: { step: number; at: number } | null = null;
  /** The highest step asked for each page and width. */
  private readonly asked = new Map<string, number>();
  /** Since when a page and width's sharp copy has been replaced by a soft one. */
  private readonly soft = new Map<string, number>();
  /** When each was last asked for again over that. */
  private readonly again = new Map<string, number>();
  private readonly frames = new Map<string, number>();

  /** The zoom a screen's page is to draw its pictures for when it takes a snapshot. */
  zoomFor(frameId: string): number {
    return this.frames.get(frameId) ?? 1;
  }

  /** The screen left the board. */
  forget(frameId: string): void {
    this.frames.delete(frameId);
  }

  /** A page and width's kept snapshot is now this one: drawn for a zoom or not, and whether the one before it was. */
  kept(key: string, copy: { sharp: boolean; wasSharp: boolean; now: number }): void {
    if (copy.sharp) this.soft.delete(key);
    else if (copy.wasSharp) this.soft.set(key, copy.now);
  }

  /** The resting screens to wake now to take a sharper snapshot. */
  plan(cands: Candidate[], look: Look): string[] {
    const step = zoomStep(look.zoom, look.density);
    if (step !== this.since?.step) this.since = { step, at: look.now };
    if (step === 1 || look.now - this.since.at < SHARPEN_AFTER) return [];
    if (look.calm.moving() || !look.calm.visible() || look.calm.appUp?.() === false) return [];
    const room = REFRESH_AT_ONCE - cands.filter((c) => c.waking).length;
    return this.choose(cands, step, look)
      .slice(0, Math.max(0, room))
      .map((c) => this.ask(c, cands, step, look));
  }

  /** One screen for each page and width that hasn't been asked for this step. */
  private choose(cands: Candidate[], step: number, look: Look): Candidate[] {
    const found = new Map<string, Candidate>();
    for (const c of cands) {
      const fits = c.resting && !c.waking && !c.using && c.inView && c.snapshotAt !== null;
      const key = look.keyOf(c);
      if (fits && !found.has(key) && this.wants(key, step, look.now)) found.set(key, c);
    }
    return [...found.values()];
  }

  private wants(key: string, step: number, now: number): boolean {
    return (this.asked.get(key) ?? 1) < step || this.softTooLong(key, now);
  }

  private softTooLong(key: string, now: number): boolean {
    const since = this.soft.get(key);
    if (since === undefined || now - since < SOFT_AFTER) return false;
    return now - (this.again.get(key) ?? Number.NEGATIVE_INFINITY) >= RESHARPEN_GAP;
  }

  private ask(c: Candidate, cands: Candidate[], step: number, look: Look): string {
    const key = look.keyOf(c);
    // Only an ask made over a soft copy counts against the gap; a first one for a step is the ordinary rule's.
    if ((this.asked.get(key) ?? 1) >= step) this.again.set(key, look.now);
    this.soft.delete(key);
    this.asked.set(key, step);
    for (const other of cands) if (look.keyOf(other) === key) this.frames.set(other.id, step);
    return c.id;
  }
}

/** The shell's own. */
export const sharpener = new Sharpener();
