import type { StyleProp } from '../shared/protocol.ts';

interface Saved {
  value: string;
  priority: string;
}

/**
 * Live previews as `!important` inline styles. The element's original inline
 * value is saved the first time a prop is overridden so reset restores it
 * exactly; app state and classes are never touched.
 */
export class Overrides {
  private readonly saved = new Map<Element, Map<StyleProp, Saved>>();

  set(el: Element, prop: StyleProp, value: string | null): void {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    let props = this.saved.get(el);
    if (value === null) {
      const orig = props?.get(prop);
      if (!props || !orig) return;
      restore(el, prop, orig);
      props.delete(prop);
      if (!props.size) this.saved.delete(el);
      return;
    }
    if (!props) this.saved.set(el, (props = new Map()));
    if (!props.has(prop)) {
      props.set(prop, { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) });
    }
    el.style.setProperty(prop, value, 'important');
  }

  props(el: Element): StyleProp[] {
    return [...(this.saved.get(el)?.keys() ?? [])];
  }

  reset(el: Element): void {
    for (const prop of this.props(el)) this.set(el, prop, null);
  }

  resetAll(): void {
    for (const el of [...this.saved.keys()]) this.reset(el);
  }
}

function restore(el: HTMLElement | SVGElement, prop: StyleProp, orig: Saved): void {
  if (orig.value) el.style.setProperty(prop, orig.value, orig.priority);
  else el.style.removeProperty(prop);
  if (!el.getAttribute('style')) el.removeAttribute('style');
}
