import type { ShellMessage, StyleProp } from '../shared/protocol.ts';
import type { AnchorRef } from './anchors.ts';
import { nextFrame } from './frames.ts';
import { Overrides } from './overrides.ts';
import type { ElementRegistry } from './registry.ts';

type SetStyle = Extract<ShellMessage, { type: 'set-style' }>;

/** How long a replayed edit waits for its element before it's dropped. */
const GIVE_UP_AFTER = 10_000;

/**
 * Live style previews on this page. Edits replayed on load often arrive before
 * the app has rendered (React and friends mount after DOMContentLoaded), so an
 * edit whose element isn't there yet is held and retried as the DOM fills in.
 */
export class Previews {
  private readonly overrides = new Overrides();
  /** Waiting for their element, each with its own deadline. */
  private pending: { msg: SetStyle; until: number }[] = [];
  /** Gave up (reported detached), but retried whenever the page changes: a modal may open later. */
  private parked: SetStyle[] = [];
  private watcher: MutationObserver | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private retrying = false;

  /** Every preview that found its element on this page, kept after it is taken off: which are there as it leaves. */
  private readonly known = new Map<string, SetStyle>();

  /** Ids reported detached: told when one finds its element after all, or is reset. */
  private readonly detached = new Set<string>();

  constructor(
    private readonly registry: ElementRegistry,
    /** Called after an element's preview changes. */
    private readonly onChange: (el: Element) => void,
    /** Previews whose element never turned up, and ones that turned up after all (or were reset). */
    private readonly onDetached: (ids: string[]) => void = () => {},
    private readonly onAttached: (id: string) => void = () => {},
  ) {}

  set(msg: SetStyle): void {
    if (!this.apply(msg)) this.hold(msg);
  }

  /** Remove previews from one element (and anything queued for it), or from every element. */
  reset(id?: string, anchor?: AnchorRef): void {
    this.pending = id ? this.pending.filter((p) => p.msg.id !== id) : [];
    this.parked = id ? this.parked.filter((m) => m.id !== id) : [];
    this.settle();
    if (!id) {
      this.overrides.resetAll();
      for (const d of this.detached) this.onAttached(d);
      this.detached.clear();
      return;
    }
    // Nothing is waiting for it any more: it isn't detached here.
    if (this.detached.delete(id)) this.onAttached(id);
    const el = this.registry.find(id, anchor);
    if (el) this.overrides.reset(el);
  }

  /** Re-resolve breakpoint previews after the frame resized. */
  refresh(): void {
    this.overrides.refresh();
  }

  props(el: Element): StyleProp[] {
    return this.overrides.props(el);
  }

  /** The previewed elements on the page now. */
  present(): string[] {
    return [...this.known].filter(([id, msg]) => this.registry.find(id, msg)?.isConnected).map(([id]) => id);
  }

  /** The element's inline style without these previews (a snapshot is of the page, not of them). */
  pageStyle(el: Element): string | null | undefined {
    return this.overrides.pageStyle(el);
  }

  private apply(msg: SetStyle): boolean {
    const el = this.registry.find(msg.id, msg);
    if (!el) return false;
    this.overrides.set(el, msg.prop, msg.value, msg.media);
    this.known.set(msg.id, msg);
    this.onChange(el);
    if (this.detached.delete(msg.id)) this.onAttached(msg.id);
    return true;
  }

  private hold(msg: SetStyle): void {
    this.pending.push({ msg, until: Date.now() + GIVE_UP_AFTER });
    this.settle();
  }

  /** Retry what's waiting or parked (at most once a frame), give up on what's past its deadline. */
  private retry = (): void => {
    if (this.retrying) return;
    this.retrying = true;
    nextFrame(() => {
      this.retrying = false;
      this.pending = this.pending.filter((p) => !this.apply(p.msg));
      this.parked = this.parked.filter((m) => !this.apply(m));
      this.settle();
    });
  };

  private expire = (): void => {
    this.deadline = null;
    const now = Date.now();
    const lost = this.pending.filter((p) => p.until <= now).map((p) => p.msg);
    this.pending = this.pending.filter((p) => p.until > now);
    this.parked.push(...lost);
    const ids = [...new Set(lost.map((m) => m.id))].filter((id) => !this.detached.has(id));
    for (const id of ids) this.detached.add(id);
    if (ids.length) this.onDetached(ids);
    this.settle();
  };

  /** Watch the page while anything waits or is parked; one timer for the nearest deadline. */
  private settle(): void {
    const waiting = this.pending.length + this.parked.length > 0;
    if (waiting && !this.watcher) {
      this.watcher = new MutationObserver(this.retry);
      this.watcher.observe(document.documentElement, { childList: true, subtree: true });
    } else if (!waiting && this.watcher) {
      this.watcher.disconnect();
      this.watcher = null;
    }
    if (this.deadline) clearTimeout(this.deadline);
    this.deadline = null;
    if (this.pending.length) {
      const next = Math.min(...this.pending.map((p) => p.until));
      this.deadline = setTimeout(this.expire, Math.max(0, next - Date.now()));
    }
  }
}
