import type { ResolvedValue, StyleProp } from '../shared/protocol.ts';
import { readStyle, resolveValue } from './probe.ts';
import { MAX_RULES } from './usedTokens.ts';
import { variantClassesSetting } from './variantSetting.ts';

type Want = Partial<Record<StyleProp, string>>;

/**
 * An element's computed values for the props in `want`, what each wanted value comes to on it, and the props a class
 * under a variant sets on it as it is now.
 */
export function measureStyles(el: Element, want: Want) {
  const styles: Partial<Record<StyleProp, string>> = {};
  const wanted: Partial<Record<StyleProp, ResolvedValue>> = {};
  for (const [prop, value] of Object.entries(want) as [StyleProp, string][]) {
    styles[prop] = readStyle(el, prop);
    wanted[prop] = safely(el, prop, value);
  }
  const variantSet = variantClassesSetting(el, Object.keys(want) as StyleProp[], MAX_RULES);
  return { styles, wanted, ...(Object.keys(variantSet).length > 0 && { variantSet }) };
}

/** A page's own patches to `animate` or `CSS.supports` could throw: that's no answer, not a broken message. */
function safely(el: Element, prop: StyleProp, value: string): ResolvedValue {
  try {
    return resolveValue(el, prop, value);
  } catch (e) {
    return { unresolved: `trying it failed: ${(e as Error).message}` };
  }
}
