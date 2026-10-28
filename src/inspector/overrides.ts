import type { StyleProp } from '../shared/protocol.ts';

interface Saved {
  value: string;
  priority: string;
}

/** Override values for one prop: '' is "all widths", other keys are media queries. */
type Scoped = Map<string, string>;

interface Entry {
  original: Saved;
  values: Scoped;
}

/**
 * Live previews as `!important` inline styles. The element's original inline
 * value is saved the first time a prop is overridden so reset restores it
 * exactly; app state and classes are never touched.
 *
 * An override can be scoped to a media query. The page lives in the canvas
 * frame, so its media queries match the frame size; `refresh()` re-resolves
 * every element when the frame resizes. A matching scoped value beats the
 * all-widths one.
 */
export class Overrides {
  private readonly entries = new Map<Element, Map<StyleProp, Entry>>();

  set(el: Element, prop: StyleProp, value: string | null, media: string | null = null): void {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    let props = this.entries.get(el);
    const key = media ?? '';
    if (value === null) {
      const entry = props?.get(prop);
      if (!props || !entry) return;
      entry.values.delete(key);
      if (!entry.values.size) {
        restore(el, prop, entry.original);
        props.delete(prop);
        if (!props.size) this.entries.delete(el);
        return;
      }
    } else {
      if (!props) this.entries.set(el, (props = new Map()));
      let entry = props.get(prop);
      if (!entry) {
        const original = { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
        props.set(prop, (entry = { original, values: new Map() }));
      }
      entry.values.set(key, value);
    }
    resolve(el, prop, props.get(prop)!);
  }

  props(el: Element): StyleProp[] {
    return [...(this.entries.get(el)?.keys() ?? [])];
  }

  /** Re-resolve scoped overrides against the current frame size. */
  refresh(): void {
    for (const [el, props] of this.entries) {
      for (const [prop, entry] of props) resolve(el as HTMLElement, prop, entry);
    }
  }

  reset(el: Element): void {
    const props = this.entries.get(el);
    if (!props) return;
    for (const [prop, entry] of props) restore(el as HTMLElement, prop, entry.original);
    this.entries.delete(el);
  }

  resetAll(): void {
    for (const el of [...this.entries.keys()]) this.reset(el);
  }
}

function resolve(el: HTMLElement | SVGElement, prop: StyleProp, entry: Entry): void {
  let value: string | undefined;
  for (const [media, v] of entry.values) {
    if (media && matchMedia(media).matches) value = v;
  }
  value ??= entry.values.get('');
  if (value === undefined) restore(el, prop, entry.original);
  else el.style.setProperty(prop, value, 'important');
}

function restore(el: HTMLElement | SVGElement, prop: StyleProp, orig: Saved): void {
  if (orig.value) el.style.setProperty(prop, orig.value, orig.priority);
  else el.style.removeProperty(prop);
  if (!el.getAttribute('style')) el.removeAttribute('style');
}
