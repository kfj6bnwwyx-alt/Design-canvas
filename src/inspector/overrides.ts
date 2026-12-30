import { CORNERS } from '../shared/corners.ts';
import type { StyleProp } from '../shared/protocol.ts';

interface Declared {
  name: string;
  value: string;
  priority: string;
}

/** What the element's own inline style had for a prop: the declaration, and for a shorthand each longhand of it. */
interface Saved extends Declared {
  sides: Declared[];
}

const SIDES = ['top', 'right', 'bottom', 'left'];

/**
 * What a shorthand prop sets: each is saved on its own, since the page may have set one side itself
 * (`border-left-width`), which removing the shorthand would take with it.
 */
const LONGHANDS: Partial<Record<StyleProp, string[]>> = {
  gap: ['row-gap', 'column-gap'],
  'border-radius': [...CORNERS],
  ...Object.fromEntries(
    (['width', 'style', 'color'] as const).map((part) => [`border-${part}`, SIDES.map((s) => `border-${s}-${part}`)]),
  ),
};

const declared = (el: HTMLElement | SVGElement, name: string): Declared => ({
  name,
  value: el.style.getPropertyValue(name),
  priority: el.style.getPropertyPriority(name),
});

const savedOf = (el: HTMLElement | SVGElement, prop: StyleProp): Saved => ({
  ...declared(el, prop),
  sides: (LONGHANDS[prop] ?? []).map((name) => declared(el, name)),
});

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
      original: savedOf(el, prop),
      values: new Map(),
    };
    keepUp(el, prop, entry);
    if (value === null) entry.values.delete(key);
    else entry.values.set(key, value);

    if (entry.values.size) {
      props.set(prop, entry);
      atOnce(el, () => resolve(el, prop, entry));
    } else if (props.delete(prop)) {
      atOnce(el, () => restore(el, entry.original));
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
      restore(copy, entry.original);
    }
    return copy.getAttribute('style');
  }

  /** Re-resolve scoped overrides against the current frame size. */
  refresh(): void {
    for (const [el, props] of this.entries) {
      for (const [prop, entry] of props) {
        keepUp(el as HTMLElement, prop, entry);
        atOnce(el, () => resolve(el as HTMLElement, prop, entry));
      }
    }
  }

  reset(el: Element): void {
    const props = this.entries.get(el);
    if (!props) return;
    for (const [prop, entry] of props) {
      keepUp(el as HTMLElement, prop, entry);
      atOnce(el, () => restore(el as HTMLElement, entry.original));
    }
    this.entries.delete(el);
  }

  resetAll(): void {
    for (const el of [...this.entries.keys()]) this.reset(el);
  }
}

/**
 * A preview shows at once. A transition the write starts on the element is ended: left to run, what is measured next
 * is a colour or a size on the way there, which the panel would take for the value.
 */
function atOnce(el: Element, write: () => void): void {
  const before = new Set(el.getAnimations?.());
  write();
  for (const a of el.getAnimations?.() ?? []) if ('transitionProperty' in a && !before.has(a)) a.cancel();
}

/**
 * The page may have written the prop itself since (a component drawn again by a hot update sets its new inline style,
 * or takes it off), which replaces the override, always `!important`: what the page wrote is now the original.
 */
function keepUp(el: HTMLElement | SVGElement, prop: StyleProp, entry: Entry): void {
  if (el.style.getPropertyPriority(prop) === 'important') return;
  const { sides } = entry.original;
  // A side the override still holds is as it was; one the page wrote over is the page's now.
  const now = sides.map((side) =>
    el.style.getPropertyPriority(side.name) === 'important' ? side : { ...declared(el, side.name), priority: '' },
  );
  const wholly = now.every((side, i) => side !== sides[i]);
  const whole = wholly ? { ...declared(el, prop), priority: '' } : { name: prop, value: '', priority: '' };
  entry.original = { ...whole, sides: now };
}

function resolve(el: HTMLElement | SVGElement, prop: StyleProp, entry: Entry): void {
  let value: string | undefined;
  for (const [media, v] of entry.values) {
    if (media && matchMedia(media).matches) value = v;
  }
  value ??= entry.values.get('');
  if (value === undefined) restore(el, entry.original);
  else el.style.setProperty(prop, value, 'important');
}

function put(el: HTMLElement | SVGElement, { name, value, priority }: Declared): void {
  if (value) el.style.setProperty(name, value, priority);
  else el.style.removeProperty(name);
}

function restore(el: HTMLElement | SVGElement, original: Saved): void {
  put(el, original);
  // With no shorthand of its own, what the element had of one side goes back on its own.
  if (!original.value) for (const side of original.sides) if (side.value) put(el, side);
  if (!el.getAttribute('style')) el.removeAttribute('style');
}
