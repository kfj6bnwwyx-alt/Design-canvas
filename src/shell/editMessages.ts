import type { Change } from '../shared/edit.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { Scope } from './edits.ts';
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
  el: Pick<ElementSnapshot, 'classes'>,
  prop: StyleProp,
  real: string,
  value: string,
  scope: Scope | null,
) => ({
  css: { from: real, to: value },
  payload: {
    from: scale.current(prop, el.classes, scope) ?? real,
    to: scale.describe(prop, value, scope),
    offScale: !scale.onScale(prop, value),
  },
});

/** Props changed, for the panel's markers. */
export const changedIn = (changes: Change[]): Set<string> => new Set(changes.map((c) => c.prop));

/** Changed props whose new value is off the scale, for the panel's warnings. */
export const offScaleIn = (changes: Change[]): Set<string> =>
  new Set(changes.filter((c) => c.offScale).map((c) => c.prop));
