import { lostTokens } from '../model/cornerTokens.ts';
import { changeKey, type Scope, stillWrites, type ValuePair } from '../model/edits.ts';
import type { Change } from '../shared/edit.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { tokenUse } from '../shared/tokens.ts';
import type { CssScale } from './scaleCore.ts';

/** The message that previews a value on an element, or takes the preview off with `null`. */
export const setStyleMessage = (
  el: Pick<ElementSnapshot, 'selector' | 'text' | 'html'>,
  id: string,
  prop: StyleProp,
  value: string | null,
  scope: Scope | null,
) =>
  ({
    type: 'set-style',
    id,
    selector: el.selector,
    text: el.text,
    html: el.html,
    prop,
    value,
    media: scope?.media ?? null,
  }) as const;

/**
 * What a change is, as CSS for checking it and in the project's terms for Claude: `from` there is the class that sets
 * the prop today, or its CSS value when no class does. `real` is the value the page really has under any preview.
 */
export const valuesFor = (
  scale: CssScale,
  el: Pick<ElementSnapshot, 'classes' | 'tokens' | 'variantSet'>,
  prop: StyleProp,
  real: string,
  value: string,
  scope: Scope | null,
  /** The token the page's own value came from, when the edit knows (originalToken); else the snapshot is asked. */
  was?: { token?: string },
  /** The width of the screen the change is made in, to tell whether a variant's class is the one in force there. */
  width?: number,
) => {
  const token = tokenUse(value)?.name ?? scale.themeToken?.(prop, value);
  const fromClass = scale.current(prop, el.classes, scope);
  const to = scale.describe(prop, value, scope, { cls: fromClass, value: real });
  const kept = was ? was.token : el.tokens?.[prop];
  const fromToken = kept && !stillWrites(kept, { css: value, payload: to }) ? kept : undefined;
  // A scoped edit reads the class of its own variant; only an all-widths one can be shadowed by another's.
  const overriddenBy = !scope && width !== undefined ? shadowingClass(scale, el, prop, width) : null;
  return {
    // The page's own token is told whether or not it is replaced: the edit keeps it for the changes that come after.
    css: { from: real, to: value, ...(kept && { fromToken: kept }) },
    payload: {
      from: fromClass ?? real,
      to,
      // A token is a name the page gave the value: never off the scale, whatever the framework makes of `var()`.
      offScale: !token && !scale.onScale(prop, value),
      token,
      fromToken,
      ...(overriddenBy && { overriddenBy }),
    },
  };
};

/**
 * The class that sets the prop over the base class where the change is made: one under a width variant that applies at
 * the screen's width, else one under another variant the page says is in force (`variantSet`).
 */
function shadowingClass(
  scale: CssScale,
  el: Pick<ElementSnapshot, 'classes' | 'variantSet'>,
  prop: StyleProp,
  width: number,
): string | null {
  const wide = scale.inForce?.(prop, el.classes, width);
  if (wide) return wide;
  const state = el.variantSet?.[prop];
  return state && scale.stateVariant?.(state) ? state : null;
}

/** Props changed, for the panel's markers. */
export const changedIn = (changes: Change[]): Set<string> => new Set(changes.map((c) => c.prop));

/**
 * Changed props whose value came from a token and is now none's (typed over, or another kind of value), each with the
 * token or tokens it replaces (`values` says a radius's corners'), for the panel's warnings. A token swapped for
 * another token replaces nothing.
 */
export const replacedIn = (changes: Change[], values: Record<string, ValuePair> = {}): Map<string, string> =>
  new Map(
    changes.flatMap((c) => {
      const lost = lostTokens(c, values[changeKey(c.prop, c.media)]);
      return lost ? [[c.prop, lost] as const] : [];
    }),
  );

/** Changed props a class under a width variant sets at the screen's width, each with that class, for the panel's warnings. */
export const overriddenIn = (changes: Change[]): Map<string, string> =>
  new Map(changes.flatMap((c) => (c.overriddenBy ? [[c.prop, c.overriddenBy] as const] : [])));

/** Changed props whose new value is off the scale, for the panel's warnings. */
export const offScaleIn = (changes: Change[]): Set<string> =>
  new Set(changes.filter((c) => c.offScale).map((c) => c.prop));
