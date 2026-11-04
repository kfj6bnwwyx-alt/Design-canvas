import type { ResolvedValue, StyleProp } from '../shared/protocol.ts';
import { readStyle, resolveValue } from './probe.ts';

type Want = Partial<Record<StyleProp, string>>;

/** An element's computed values for the props in `want`, and what each wanted value comes to on it. */
export function measureStyles(el: Element, want: Want) {
  const styles: Partial<Record<StyleProp, string>> = {};
  const wanted: Partial<Record<StyleProp, ResolvedValue>> = {};
  for (const [prop, value] of Object.entries(want) as [StyleProp, string][]) {
    styles[prop] = readStyle(el, prop);
    wanted[prop] = safely(el, prop, value);
  }
  return { styles, wanted };
}

/** A page's own patches to `animate` or `CSS.supports` could throw: that's no answer, not a broken message. */
function safely(el: Element, prop: StyleProp, value: string): ResolvedValue {
  try {
    return resolveValue(el, prop, value);
  } catch (e) {
    return { unresolved: `trying it failed: ${(e as Error).message}` };
  }
}
