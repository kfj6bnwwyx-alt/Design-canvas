// Following the elements comment pins sit on (docs/plan-comments.md "Pins"):
// the shell draws pins over the screen, so it needs each element's box as the
// page scrolls, lays out or changes.

import type { InspectorMessage, PinRect, PinRef } from '../shared/protocol.ts';
import { resolveAnchor } from './anchors.ts';

/** How often to look again for an element that's missing (resolving every frame would cost too much). */
const RETRY_MS = 500;

export class PinTracker {
  private pins: PinRef[] = [];
  private found = new Map<string, { el: Element | null; moved: boolean; at: number }>();
  private last = '';

  constructor(private readonly send: (msg: InspectorMessage) => void) {}

  /** Follow a new list of pins; reports at once, even when nothing moved. */
  track(pins: PinRef[]): void {
    this.pins = pins;
    this.found.clear();
    this.last = '';
    this.update();
  }

  /** Per animation frame: measure each pin's element, and report when any box changed. */
  update(): void {
    if (!this.pins.length && this.last === '{}') return;
    const now = performance.now();
    const rects: Record<string, PinRect | null> = {};
    for (const pin of this.pins) {
      let hit = this.found.get(pin.id);
      if (!hit || (hit.el ? !hit.el.isConnected : now - hit.at > RETRY_MS)) {
        const r = resolveAnchor(pin);
        hit = { el: r?.el ?? null, moved: r?.how === 'moved', at: now };
        this.found.set(pin.id, hit);
      }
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
    if (json === this.last) return;
    this.last = json;
    this.send({ type: 'pin-rects', rects });
  }
}
