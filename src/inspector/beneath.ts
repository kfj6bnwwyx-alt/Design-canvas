// What an element would show without the canvas's previews, for those props an edit of another instance is previewed on:
// a change to this one alone starts from its own value, not from the other's. Read by taking the previews off for as long
// as it takes to read, so kept until something it goes by changes.

import type { StyleProp } from '../shared/protocol.ts';
import type { Overrides } from './overrides.ts';
import { styleValue } from './snapshot.ts';

type Beneath = Partial<Record<StyleProp, string>>;

/** Read with the element's inline style at `bare`, and put it back; nothing on it starts a transition of its own. */
function readBare(el: HTMLElement | SVGElement, bare: string, props: StyleProp[]): Beneath {
  const had = el.style.cssText;
  const as = (css: string) => {
    el.style.cssText = css;
    el.style.setProperty('transition', 'none', 'important');
    return getComputedStyle(el);
  };
  const cs = as(bare);
  const values = Object.fromEntries(props.map((prop) => [prop, styleValue(cs, prop)]));
  // Taken in with the previews back before transitions are, or the way back would be one.
  void as(had).opacity;
  el.style.cssText = had;
  return values;
}

export class BeneathPreviews {
  private readonly kept = new WeakMap<Element, { key: string; values: Beneath }>();

  constructor(private readonly overrides: Pick<Overrides, 'sharedProps' | 'pageStyle'>) {}

  /** The page's own values under the shared previews, or undefined where there are none. */
  read(el: Element): Beneath | undefined {
    const props = this.overrides.sharedProps(el);
    if (!props.length || !(el instanceof HTMLElement || el instanceof SVGElement)) return undefined;
    const bare = this.overrides.pageStyle(el) ?? '';
    const key = JSON.stringify([props, bare, el.getAttribute('class'), innerWidth]);
    const had = this.kept.get(el);
    if (had?.key === key) return had.values;
    const values = readBare(el, bare, props);
    this.kept.set(el, { key, values });
    return values;
  }
}
