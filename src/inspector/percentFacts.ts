// What a percent on an element refers to, read from the page: the containing block's boxes and the few things on the
// element that decide whether the arithmetic in percentLengths.ts holds. Anything that can't be read for certain comes
// back as the answer that leaves the value unresolved.

import { axisOf, type PercentFacts } from './percentLengths.ts';

const style = (el: Element) => getComputedStyle(el);
const px = (el: Element, prop: string): number => Number.parseFloat(style(el).getPropertyValue(prop)) || 0;

/** Whether the element lays out left to right in a horizontal writing mode: the one case a width is the inline size. */
const horizontalLtr = (el: Element): boolean => {
  const cs = style(el);
  return cs.getPropertyValue('writing-mode').startsWith('horizontal') && cs.getPropertyValue('direction') === 'ltr';
};

/** Something other than `position` that makes a box the containing block of what is placed absolutely or fixed. */
function transformsItsDescendants(el: Element): boolean {
  const cs = style(el);
  const set = (prop: string) => !['', 'none', 'normal', 'auto'].includes(cs.getPropertyValue(prop).trim());
  const will = cs.getPropertyValue('will-change');
  const contain = cs.getPropertyValue('contain');
  return (
    ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdrop-filter'].some(set) ||
    /transform|perspective|filter/.test(will) ||
    /layout|paint|strict|content/.test(contain) ||
    cs.getPropertyValue('container-type') !== 'normal'
  );
}

/** The keyword or unit of a computed property, where the browser keeps the computed value apart from the used one. */
function typed(el: Element, prop: string): { keyword?: string; unit?: string } | null {
  const map = (el as Element & { computedStyleMap?: () => { get: (p: string) => unknown } }).computedStyleMap?.();
  const value = map?.get(prop) as { value?: unknown; unit?: unknown } | undefined;
  if (!value) return null;
  if (typeof value.unit === 'string') return { unit: value.unit };
  return typeof value.value === 'string' ? { keyword: value.value } : null;
}

/** Whether an element's height is known without laying out what is in it: a length, or a percent of a height that is. */
function definiteHeight(el: Element): boolean {
  const height = typed(el, 'height');
  if (height?.unit === 'px') return true;
  if (height?.unit !== 'percent') return false;
  const position = style(el).getPropertyValue('position');
  if (position === 'absolute' || position === 'fixed' || el === el.ownerDocument.documentElement) return true;
  return !!el.parentElement && definiteHeight(el.parentElement);
}

/** What an element's width is, as far as the browser can say: `auto` or not; null when it can't. */
const widthIsAuto = (el: Element): boolean | null => {
  const width = typed(el, 'width');
  return width ? width.keyword === 'auto' : null;
};

type Block = NonNullable<PercentFacts['block']>;

const viewport = (doc: Document): Block | null =>
  doc.compatMode === 'CSS1Compat'
    ? {
        contentWidth: doc.documentElement.clientWidth,
        contentHeight: doc.documentElement.clientHeight,
        paddingWidth: doc.documentElement.clientWidth,
        paddingHeight: doc.documentElement.clientHeight,
      }
    : null;

/** An element's padding box as a containing block. */
const paddingBox = (el: Element): Block => ({
  contentWidth: el.clientWidth - px(el, 'padding-left') - px(el, 'padding-right'),
  contentHeight: el.clientHeight - px(el, 'padding-top') - px(el, 'padding-bottom'),
  paddingWidth: el.clientWidth,
  paddingHeight: el.clientHeight,
});

/** The nearest ancestor that is the containing block of a placed element; `undefined` when it ends in a shadow root. */
function placedAncestor(el: Element, fixed: boolean): Element | null | undefined {
  let at = el.parentElement;
  while (at) {
    const placed = !fixed && style(at).getPropertyValue('position') !== 'static';
    if (placed || transformsItsDescendants(at)) return at;
    at = at.parentElement;
  }
  const top = el.parentNode instanceof ShadowRoot || (el.getRootNode() instanceof ShadowRoot && !el.parentElement);
  return top ? undefined : null;
}

function blockOf(el: Element, position: string): Block | null {
  if (position === 'absolute' || position === 'fixed') {
    const ancestor = placedAncestor(el, position === 'fixed');
    if (ancestor === undefined) return null;
    return ancestor && ancestor !== el.ownerDocument.documentElement
      ? paddingBox(ancestor)
      : viewport(el.ownerDocument);
  }
  const parent = el.parentElement;
  if (!parent) return null;
  const block = paddingBox(parent);
  return { ...block, contentHeight: definiteHeight(parent) ? block.contentHeight : null };
}

const FREE = ['0px', 'auto', 'none'];

/** What a border box can't be smaller than along the axis, and whether min and max leave the size alone. */
function sizing(el: Element, prop: string): Pick<PercentFacts, 'clampFree' | 'floor'> {
  const cs = style(el);
  const axis = axisOf(prop);
  if (!axis) return { clampFree: false, floor: 0 };
  const [a, b] = axis === 'width' ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const clampFree = ['min', 'max'].every((m) => FREE.includes(cs.getPropertyValue(`${m}-${axis}`).trim()));
  const edges = [`padding-${a}`, `padding-${b}`, `border-${a}-width`, `border-${b}-width`];
  return {
    clampFree,
    floor: cs.getPropertyValue('box-sizing') === 'border-box' ? edges.reduce((sum, e) => sum + px(el, e), 0) : 0,
  };
}

/** What a percent for `prop` on this element depends on. */
export function percentFactsOf(el: Element, prop: string): PercentFacts {
  const cs = style(el);
  const position = cs.getPropertyValue('position');
  const parent = el.parentElement;
  return {
    position,
    display: cs.getPropertyValue('display'),
    parentDisplay: parent ? style(parent).getPropertyValue('display') : '',
    horizontalLtr: horizontalLtr(el) && (!parent || horizontalLtr(parent)),
    widthAuto: widthIsAuto(el),
    block: blockOf(el, position),
    ...sizing(el, prop),
  };
}
