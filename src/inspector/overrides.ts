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
 * exactly (or what the page has written over the override since); app state and classes are never touched.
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
    const key = media ?? '';
    const props = this.entries.get(el) ?? new Map<StyleProp, Entry>();
    const entry = props.get(prop) ?? {
      original: { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) },
      values: new Map(),
    };
    keepUp(el, prop, entry);
    if (value === null) entry.values.delete(key);
    else entry.values.set(key, value);

    if (entry.values.size) {
      props.set(prop, entry);
      resolve(el, prop, entry);
    } else if (props.delete(prop)) {
      restore(el, prop, entry.original);
    }
    if (props.size) this.entries.set(el, props);
    else this.entries.delete(el);
  }

  props(el: Element): StyleProp[] {
    return [...(this.entries.get(el)?.keys() ?? [])];
  }

  /**
   * The element's inline style as the page has it, with these overrides taken back out; undefined when none are on it.
   * Worked out on a detached copy, so the page itself never changes.
   */
  pageStyle(el: Element): string | null | undefined {
    const props = this.entries.get(el);
    if (!props) return undefined;
    const copy = document.createElement('div');
    copy.setAttribute('style', el.getAttribute('style') ?? '');
    for (const [prop, entry] of props) {
      keepUp(el as HTMLElement, prop, entry);
      restore(copy, prop, entry.original);
    }
    return copy.getAttribute('style');
  }

  /** Re-resolve scoped overrides against the current frame size. */
  refresh(): void {
    for (const [el, props] of this.entries) {
      for (const [prop, entry] of props) {
        keepUp(el as HTMLElement, prop, entry);
        resolve(el as HTMLElement, prop, entry);
      }
    }
  }

  reset(el: Element): void {
    const props = this.entries.get(el);
    if (!props) return;
    for (const [prop, entry] of props) {
      keepUp(el as HTMLElement, prop, entry);
      restore(el as HTMLElement, prop, entry.original);
    }
    this.entries.delete(el);
  }

  resetAll(): void {
    for (const el of [...this.entries.keys()]) this.reset(el);
  }
}

/**
 * The page may have written the prop itself since (a component drawn again by a hot update sets its new inline style,
 * or takes it off), which replaces the override, always `!important`: what the page wrote is now the original.
 */
function keepUp(el: HTMLElement | SVGElement, prop: StyleProp, entry: Entry): void {
  if (el.style.getPropertyPriority(prop) === 'important') return;
  entry.original = { value: el.style.getPropertyValue(prop), priority: '' };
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
