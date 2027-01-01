// What the panel's groups of fields are given for a selected element, made apart so the bar at it can have it too.
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import type { EditsDomain } from './domains.ts';
import type { GroupProps } from './StyleGroups.tsx';
import type { CssScale } from './scaleCore.ts';
import type { ElementSelection } from './selection.ts';
import { partOfFont, replacesToken } from './tokenField.ts';
import type { TokenChoices } from './tokenRows.ts';
import { overriddenWarning, passingWarning } from './variantOverride.ts';

export interface GroupInput {
  el: ElementSnapshot;
  scale: CssScale;
  /** Props with a pending change on this element. */
  changed: Set<string>;
  /** Changed props whose new value is off the framework's scale. */
  offScale: Set<string>;
  /** Changed props whose value was a token's and is now none's, with the token each replaces. */
  replaced: ReadonlyMap<string, string>;
  /** Changed props a class under a width variant sets at this screen's width, with that class. */
  overridden?: ReadonlyMap<string, string>;
  /** The width query that sets the radius, when a change made here is for all widths and is written as CSS values. */
  radiusMedia?: string;
  /** The page's tokens a field can be given: its colours, and its sizes. */
  tokens: TokenChoices;
  onChange: GroupProps['onChange'];
}

const NONE: ReadonlyMap<string, string> = new Map();
const OFF_SCALE = 'Off the scale: sent as an arbitrary value. Use ↑/↓ to snap back onto it.';

/** What a field's guardrail says: a token it replaces first, since that is the more particular, else that it is off the scale. */
function warningFor(
  prop: string,
  replaced: ReadonlyMap<string, string>,
  offScale: Set<string>,
  overridden: ReadonlyMap<string, string>,
): string | undefined {
  const token = replaced.get(prop);
  if (token) return replacesToken(token);
  const shadow = overridden.get(prop);
  if (shadow) return overriddenWarning(shadow);
  return offScale.has(prop) ? OFF_SCALE : undefined;
}

/** What a changed radius says where the page's own width rules set it too. */
export const radiusByWidth = (media: string): string =>
  `@media ${media} also sets this radius: a change at all widths may write this screen’s corners there too.`;

/**
 * A field's whole warning: the guardrail's, and on a changed field the class that sets it under the pointer or the
 * focus, and on a changed radius the width query that sets it.
 */
function fieldWarning(
  guard: string | undefined,
  passing: string | null | undefined,
  media: string | undefined,
): string | undefined {
  return (
    [guard, passing && passingWarning(passing), media && radiusByWidth(media)].filter(Boolean).join('\n') || undefined
  );
}

export function groupProps({
  el,
  scale,
  changed,
  offScale,
  replaced,
  overridden = NONE,
  radiusMedia,
  tokens,
  onChange,
}: GroupInput): GroupProps {
  return {
    el,
    changed,
    onChange,
    warn: (prop: StyleProp) =>
      fieldWarning(
        partOfFont(prop, changed.has(prop), el.fontToken) ?? warningFor(prop, replaced, offScale, overridden),
        changed.has(prop) ? scale.passing?.(prop, el.classes) : null,
        prop === 'border-radius' && changed.has(prop) ? radiusMedia : undefined,
      ),
    colors: tokens.colors,
    sizes: tokens.sizes,
    opacities: tokens.opacities,
    step: (prop: StyleProp) => (v: number, s: number) => scale.step(prop, v, s),
  };
}

/** What of the edits an element's fields read and write. */
export type ElementEdits = Pick<
  EditsDomain,
  'scale' | 'scope' | 'changedProps' | 'offScaleProps' | 'replacedProps' | 'overriddenProps' | 'change' | 'changing'
>;

/** What the fields of a selected element are given, in the panel and in the bar at it alike. */
export function elementInput(sel: ElementSelection, edits: ElementEdits, tokens: TokenChoices): GroupInput {
  const { scope } = edits;
  return {
    el: sel.el,
    scale: edits.scale,
    changed: edits.changedProps(sel, scope),
    offScale: edits.offScaleProps(sel, scope),
    replaced: edits.replacedProps(sel, scope),
    overridden: edits.overriddenProps(sel, scope),
    // Only plain CSS: with a framework the classes under width variants are what says it (`overridden`).
    radiusMedia: !scope && edits.scale.css === 'none' ? sel.el.radiusMedia : undefined,
    tokens,
    // What was picked on a snapshot is read, never edited: a preview would be lost with it, and can't be verified.
    onChange: (prop, value, part) => {
      if (sel.snapshot) return;
      edits.changing(`${sel.frameId} ${sel.el.id} ${scope?.media ?? ''} ${prop} ${part ?? ''}`);
      edits.change(sel, prop, value, scope);
    },
  };
}
