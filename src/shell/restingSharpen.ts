// A resting screen's saved page carries its large pictures drawn at the size they are shown (imageShrink.ts), which is
// soft once the board is zoomed past 100%. A resting screen looked at above that for a while is woken to take its
// snapshot again, its pictures drawn for the zoom, within the same bytes: once per page and width for a zoom step,
// a few at a time (as a refresh is, restingRefresh.ts). Back at 100% nothing is retaken.

import { type Candidate, REFRESH_AT_ONCE } from './resting.ts';
import type { Calm } from './restingRefresh.ts';

/** How long a screen is looked at above 100% before it's woken for it, in ms. */
export const SHARPEN_AFTER = 4000;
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
  private readonly frames = new Map<string, number>();

  /** The zoom a screen's page is to draw its pictures for when it takes a snapshot. */
  zoomFor(frameId: string): number {
    return this.frames.get(frameId) ?? 1;
  }

  /** The resting screens to wake now to take a sharper snapshot. */
  plan(cands: Candidate[], look: Look): string[] {
    const step = zoomStep(look.zoom, look.density);
    if (step !== this.since?.step) this.since = { step, at: look.now };
    if (step === 1 || look.now - this.since.at < SHARPEN_AFTER) return [];
    if (look.calm.moving() || !look.calm.visible() || look.calm.appUp?.() === false) return [];
    const room = REFRESH_AT_ONCE - cands.filter((c) => c.waking).length;
    return this.choose(cands, step, look.keyOf)
      .slice(0, Math.max(0, room))
      .map((c) => this.ask(c, cands, step, look));
  }

  /** One screen for each page and width that hasn't been asked for this step. */
  private choose(cands: Candidate[], step: number, keyOf: Look['keyOf']): Candidate[] {
    const found = new Map<string, Candidate>();
    for (const c of cands) {
      const fits = c.resting && !c.waking && !c.using && c.inView && c.snapshotAt !== null;
      const key = keyOf(c);
      if (fits && !found.has(key) && (this.asked.get(key) ?? 1) < step) found.set(key, c);
    }
    return [...found.values()];
  }

  private ask(c: Candidate, cands: Candidate[], step: number, look: Look): string {
    const key = look.keyOf(c);
    this.asked.set(key, step);
    for (const other of cands) if (look.keyOf(other) === key) this.frames.set(other.id, step);
    return c.id;
  }
}

/** The shell's own. */
export const sharpener = new Sharpener();
