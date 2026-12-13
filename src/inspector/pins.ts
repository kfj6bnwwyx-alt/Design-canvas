// Following the elements comment pins sit on (docs/plan-comments.md "Pins"):
// the shell draws pins over the screen, so it needs each element's box as the
// page scrolls, lays out or changes.

import type { InspectorMessage, PinRect, PinRef } from '../shared/protocol.ts';
import { normalizeText, resolveAnchor, textOf } from './anchors.ts';

/** How often to check a found element still has its text (an app can reuse a node for other content). */
const CHECK_MS = 500;
/** Looking again for a missing element backs off from this to MAX_RETRY_MS: resolving can scan the page. */
const RETRY_MS = 500;
const MAX_RETRY_MS = 8000;

/** A look woken by a page change waits at least this many times as long as the last look took, so it costs a tenth at most. */
const WAKE_COST_FACTOR = 10;

interface Hit {
  el: Element | null;
  moved: boolean;
  /** When it was last looked for, and how long that took (while missing). */
  at: number;
  cost: number;
  /** When to look (missing) or check (found) again. */
  next: number;
  /** The current back-off, while missing. */
  wait: number;
}

export class PinTracker {
  private pins: PinRef[] = [];
  private found = new Map<string, Hit>();
  private last = '';

  constructor(private readonly send: (msg: InspectorMessage) => void) {}

  /** Follow a new list of pins; reports at once, even when nothing moved. */
  track(pins: PinRef[]): void {
    this.pins = pins;
    this.found.clear();
    this.last = '';
    this.update();
  }

  /**
   * The page changed: an element that is missing may be back, so its next look comes sooner than its back-off says,
   * though never within `RETRY_MS` of its last, nor within ten times what that took. A page changing all the time looks
   * at most that often, which is a share of its time the scan can't pass, however long the back-off has grown.
   */
  pageChanged(): void {
    for (const hit of this.found.values()) {
      if (hit.el) continue;
      hit.next = Math.min(hit.next, hit.at + Math.max(RETRY_MS, hit.cost * WAKE_COST_FACTOR));
    }
  }

  /** Whether there are pins to follow. */
  get active(): boolean {
    return this.pins.length > 0;
  }

  /** Measure each pin's element, and report when any box changed: then it says true, as something moved. */
  update(): boolean {
    if (!this.pins.length && this.last === '{}') return false;
    const now = performance.now();
    const rects: Record<string, PinRect | null> = {};
    for (const pin of this.pins) {
      const hit = this.locate(pin, now);
      if (!hit.el) {
        rects[pin.id] = null;
        continue;
      }
      const b = hit.el.getBoundingClientRect();
      const round = (n: number) => Math.round(n * 10) / 10;
      rects[pin.id] = {
        rect: { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) },
        moved: hit.moved,
      };
    }
    const json = JSON.stringify(rects);
    if (json === this.last) return false;
    this.last = json;
    this.send({ type: 'pin-rects', rects });
    return true;
  }

  /**
   * The pin's element: kept while it's in the page and still has its text
   * (checked every so often, cheaply), else found again, backing off while it
   * stays missing.
   */
  private locate(pin: PinRef, now: number): Hit {
    const hit = this.found.get(pin.id);
    if (hit?.el) {
      if (!hit.el.isConnected) return this.resolve(pin, now, RETRY_MS);
      if (now < hit.next) return hit;
      const want = normalizeText(pin.text);
      if (want && textOf(hit.el) !== want) return this.resolve(pin, now, RETRY_MS);
      hit.next = now + CHECK_MS;
      return hit;
    }
    if (hit && now < hit.next) return hit;
    return this.resolve(pin, now, hit ? Math.min(hit.wait * 2, MAX_RETRY_MS) : RETRY_MS);
  }

  private resolve(pin: PinRef, now: number, wait: number): Hit {
    const looked = performance.now();
    const r = resolveAnchor(pin);
    const cost = performance.now() - looked;
    const hit: Hit = r
      ? { el: r.el, moved: r.how === 'moved', at: now, cost, next: now + CHECK_MS, wait: RETRY_MS }
      : { el: null, moved: false, at: now, cost, next: now + wait, wait };
    this.found.set(pin.id, hit);
    return hit;
  }
}
