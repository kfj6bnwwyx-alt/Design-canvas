import { CORNERS } from '../shared/corners.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { atOnce } from './atOnce.ts';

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
  /**
   * What the element shares with every instance of its component (placePreviews.ts): under its own values, and each
   * edit's apart by its id, since several may be of one place. The one set last is on top.
   */
  shared: Map<string, Scoped>;
}

/** The element's own values, or the ones it shares by one edit. */
export type Layer = 'own' | { shared: string };

const layerOf = (entry: Entry, layer: Layer): Scoped | undefined =>
  layer === 'own' ? entry.values : entry.shared.get(layer.shared);

function putOn(entry: Entry, layer: Layer, key: string, value: string): void {
  const scoped = layerOf(entry, layer) ?? new Map<string, string>();
  scoped.set(key, value);
  if (layer === 'own') return;
  entry.shared.delete(layer.shared);
  entry.shared.set(layer.shared, scoped);
}

/** Take one value of a layer away, or without a `key` all of it. */
function takeOff(entry: Entry, layer: Layer, key?: string): void {
  const scoped = layerOf(entry, layer);
  if (key === undefined) scoped?.clear();
  else scoped?.delete(key);
  if (layer !== 'own' && !scoped?.size) entry.shared.delete(layer.shared);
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

  set(el: Element, prop: StyleProp, value: string | null, media: string | null = null, layer: Layer = 'own'): void {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    const key = media ?? '';
    const props = this.entries.get(el) ?? new Map<StyleProp, Entry>();
    const entry = props.get(prop) ?? {
      original: savedOf(el, prop),
      values: new Map(),
      shared: new Map(),
    };
    keepUp(el, prop, entry);
    if (value === null) takeOff(entry, layer, key);
    else putOn(entry, layer, key, value);

    if (entry.values.size + entry.shared.size) {
      props.set(prop, entry);
      atOnce(within(el), () => resolve(el, prop, entry));
    } else if (props.delete(prop)) {
      atOnce(within(el), () => restore(el, entry.original));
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

  /** The props an edit of another instance has a value for on this element. */
  sharedProps(el: Element): StyleProp[] {
    return [...(this.entries.get(el) ?? [])].filter(([, entry]) => entry.shared.size > 0).map(([prop]) => prop);
  }

  /** Re-resolve scoped overrides against the current frame size. */
  refresh(): void {
    for (const [el, props] of this.entries) {
      for (const [prop, entry] of props) {
        keepUp(el as HTMLElement, prop, entry);
        atOnce(within(el), () => resolve(el as HTMLElement, prop, entry));
      }
    }
  }

  /** Take one layer off the element: what the others have stays. */
  reset(el: Element, layer: Layer = 'own'): void {
    const props = this.entries.get(el);
    if (!props) return;
    for (const [prop, entry] of props) {
      if (!layerOf(entry, layer)?.size) continue;
      keepUp(el as HTMLElement, prop, entry);
      takeOff(entry, layer);
      const isLeft = entry.values.size + entry.shared.size > 0;
      atOnce(within(el), () =>
        isLeft ? resolve(el as HTMLElement, prop, entry) : restore(el as HTMLElement, entry.original),
      );
      if (!isLeft) props.delete(prop);
    }
    if (!props.size) this.entries.delete(el);
  }

  resetAll(): void {
    for (const [el, props] of this.entries) {
      for (const [prop, entry] of props) {
        keepUp(el as HTMLElement, prop, entry);
        restore(el as HTMLElement, entry.original);
      }
    }
    this.entries.clear();
  }
}

/** The element's animations and those inside it, which take what they inherit from it. */
const within = (el: Element) => () => el.getAnimations?.({ subtree: true });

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

/** The value a layer gives at this frame size: a matching scoped one, else the one for all widths. */
function inForce(values: Scoped): string | undefined {
  let value: string | undefined;
  for (const [media, v] of values) {
    if (media && matchMedia(media).matches) value = v;
  }
  return value ?? values.get('');
}

/** The value shared by the edit set last that gives one here. */
function shownOf(shared: Entry['shared']): string | undefined {
  let value: string | undefined;
  for (const scoped of shared.values()) value = inForce(scoped) ?? value;
  return value;
}

function resolve(el: HTMLElement | SVGElement, prop: StyleProp, entry: Entry): void {
  const value = inForce(entry.values) ?? shownOf(entry.shared);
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
