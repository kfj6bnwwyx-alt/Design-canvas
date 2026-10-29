import type { ShellMessage, StyleProp } from '../shared/protocol.ts';
import type { AnchorRef } from './anchors.ts';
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
  private pending: SetStyle[] = [];
  private watcher: MutationObserver | null = null;

  /** Ids reported detached: told when one finds its element after all. */
  private readonly detached = new Set<string>();

  constructor(
    private readonly registry: ElementRegistry,
    /** Called after an element's preview changes. */
    private readonly onChange: (el: Element) => void,
    /** Previews whose element never turned up, and ones that turned up after all. */
    private readonly onDetached: (ids: string[]) => void = () => {},
    private readonly onAttached: (id: string) => void = () => {},
  ) {}

  set(msg: SetStyle): void {
    if (!this.apply(msg)) this.hold(msg);
  }

  /** Remove previews from one element (and anything queued for it), or from every element. */
  reset(id?: string, anchor?: AnchorRef): void {
    this.pending = id ? this.pending.filter((m) => m.id !== id) : [];
    if (!id) {
      this.overrides.resetAll();
      this.detached.clear();
      return;
    }
    this.detached.delete(id);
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

  private apply(msg: SetStyle): boolean {
    const el = this.registry.find(msg.id, msg);
    if (!el) return false;
    this.overrides.set(el, msg.prop, msg.value, msg.media);
    this.onChange(el);
    if (this.detached.delete(msg.id)) this.onAttached(msg.id);
    return true;
  }

  private hold(msg: SetStyle): void {
    this.pending.push(msg);
    if (this.watcher) return;
    this.watcher = new MutationObserver(() => {
      this.pending = this.pending.filter((m) => !this.apply(m));
      if (!this.pending.length) this.stopWatching();
    });
    this.watcher.observe(document.documentElement, { childList: true, subtree: true });
    // The element never showed up (the page changed): give up, and say which edits lost their element.
    setTimeout(() => {
      const lost = [...new Set(this.pending.map((m) => m.id))];
      this.pending = [];
      this.stopWatching();
      for (const id of lost) this.detached.add(id);
      if (lost.length) this.onDetached(lost);
    }, GIVE_UP_AFTER);
  }

  private stopWatching(): void {
    this.watcher?.disconnect();
    this.watcher = null;
  }
}
