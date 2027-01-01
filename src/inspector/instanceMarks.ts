// Counting, outlining and going to the instances of a component on this page, again as the page changes. The outlines are
// the overlay's.

import { type InstancesAsk, isInstancesAsk } from '../shared/instances.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { pageArrived } from './arrival.ts';
import { showing } from './instances.ts';
import { watchShadowChanges } from './similarWatch.ts';
import { countInstances } from './toldInstances.ts';

const RECOUNT_MS = 300;
const COST_FACTOR = 10;

/** One box round all that an instance has side by side. What it drew somewhere else on the page isn't taken in. */
function around(parts: Element[]): DOMRect {
  const [first, ...rest] = parts
    .filter((el) => el.parentNode === parts[0].parentNode)
    .map((el) => el.getBoundingClientRect());
  if (!rest.length) return first;
  const all = [first, ...rest].filter((r) => r.width > 0 || r.height > 0);
  const [left, top] = [Math.min(...all.map((r) => r.left)), Math.min(...all.map((r) => r.top))];
  const [right, bottom] = [Math.max(...all.map((r) => r.right)), Math.max(...all.map((r) => r.bottom))];
  return new DOMRect(left, top, right - left, bottom - top);
}

export class InstanceMarks {
  private ask: InstancesAsk | null = null;
  private els: Element[][] = [];
  private told = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private going: ReturnType<typeof setTimeout> | undefined;
  private cost = 0;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    /** Draw an outline over each, and none elsewhere: whether anything changed. */
    private readonly draw: (rects: DOMRect[]) => boolean,
    private readonly select: (el: Element) => void,
    private readonly arrived: () => boolean = pageArrived,
    private readonly watch: typeof watchShadowChanges = watchShadowChanges,
    private readonly shown: (el: Element) => boolean = showing,
  ) {}

  /** Count these, or (null) nothing any more. An ask that isn't one is ignored. */
  set(ask: InstancesAsk | null): void {
    if (ask !== null && !isInstancesAsk(ask)) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.ask = ask;
    this.told = '';
    this.els = [];
    if (ask) {
      this.unwatch ??= this.watch(() => this.pageChanged());
      this.look(ask);
    } else {
      this.unwatch?.();
      this.unwatch = null;
      this.draw([]);
    }
  }

  /**
   * Bring the first of these into view and select it. A page that has only just loaded may not have drawn it, so it is
   * looked for until the page has arrived, whatever is counted or no longer counted meanwhile.
   */
  goTo(ask: InstancesAsk): void {
    if (!isInstancesAsk(ask)) return;
    clearTimeout(this.going);
    const settled = this.arrived();
    const el = countInstances(ask, this.shown).els[0]?.[0];
    if (el) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      this.select(el);
    } else if (!settled) this.going = setTimeout(() => this.goTo(ask), RECOUNT_MS);
  }

  get active(): boolean {
    return this.ask !== null;
  }

  /** Per frame of the redraw loop: says whether any outline moved. */
  update(): boolean {
    if (!this.ask) return false;
    const all = this.ask.outline ? this.els.map((parts) => parts.filter((el) => el.isConnected)) : [];
    return this.draw(all.filter((parts) => parts.length).map(around));
  }

  pageChanged(): void {
    if (this.ask) this.lookLater(this.ask);
  }

  private lookLater(ask: InstancesAsk): void {
    this.timer ??= setTimeout(
      () => {
        this.timer = undefined;
        this.look(ask);
      },
      Math.max(RECOUNT_MS, this.cost * COST_FACTOR),
    );
  }

  private look(ask: InstancesAsk): void {
    const began = performance.now();
    const { els, unsure, capped, marked, told } = countInstances(ask, this.shown);
    this.cost = performance.now() - began;
    this.els = els;
    this.update();
    const settled = this.arrived();
    if (!settled) this.lookLater(ask);
    const msg: InspectorMessage = {
      type: 'instances-found',
      requestId: ask.requestId,
      count: els.length,
      ...(unsure && { unsure }),
      capped,
      marked,
      ...(told !== undefined && { told }),
      settled,
    };
    const said = JSON.stringify(msg);
    if (said === this.told) return;
    this.told = said;
    this.send(msg);
  }
}
