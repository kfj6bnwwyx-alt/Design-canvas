import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { BorderGroup, ShadowGroup } from './BorderShadow.tsx';
import { CopyName } from './CopyName.tsx';
import type { CopyAsk } from './copyAsk.ts';
import { placed, type Scope } from './edits.ts';
import { ParentIcon, ResetIcon } from './icons.tsx';
import { SimilarSection } from './SimilarSection.tsx';
import { AppearanceGroup, LayoutGroup, SpacingGroup, TextGroup } from './StyleGroups.tsx';
import type { CssScale } from './scaleCore.ts';
import { partOfFont, replacesToken, unreadFields } from './tokenField.ts';
import type { TokenChoices } from './tokenRows.ts';
import type { SimilarApi } from './useSimilar.ts';
import { overriddenWarning, passingWarning } from './variantOverride.ts';

interface Props {
  el: ElementSnapshot;
  /** Its readable name, copyable (SPEC.md section 1b). */
  name: string;
  copySignal: CopyAsk | null;
  scale: CssScale;
  /** Props with a pending change on this element. */
  changed: Set<string>;
  /** Changed props whose new value is off the framework's scale. */
  offScale: Set<string>;
  /** Changed props whose value was a token's and is now none's, with the token each replaces. */
  replaced: ReadonlyMap<string, string>;
  /** Changed props a class under a width variant sets at this screen's width, with that class. */
  overridden?: ReadonlyMap<string, string>;
  /** The page's tokens a field can be given: its colours, and its sizes. */
  tokens: TokenChoices;
  /** Null: edits apply at all widths. Otherwise only at the current device's range. */
  scope: Scope | null;
  /** The current device, which a scoped edit is limited to. */
  device: string;
  onScopeChange: (scoped: boolean) => void;
  onChange: (prop: StyleProp, value: string) => void;
  onSelectParent: () => void;
  onReset: () => void;
  /** Picked on a last-seen snapshot: its values are shown, and nothing can be changed (SPEC.md, "Last-seen snapshots"). */
  readOnly?: boolean;
  /** Outlining and counting what is like it. */
  similar?: SimilarApi;
}

/** Why a snapshot's values can't be changed. */
export const READ_ONLY =
  'Last-seen snapshot: its values are shown as they were, and can’t be changed. Edits wait for the app.';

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

/** A field's whole warning: the guardrail's, and on a changed field the class that sets it under the pointer or the focus. */
function fieldWarning(guard: string | undefined, passing: string | null | undefined): string | undefined {
  return [guard, passing && passingWarning(passing)].filter(Boolean).join('\n') || undefined;
}

interface HeadProps {
  el: ElementSnapshot;
  canReset: boolean;
  onSelectParent: () => void;
  onReset: () => void;
}

/** What's selected, its size, and going to its parent or resetting it. */
function SelectionHead({ el, canReset, onSelectParent, onReset }: HeadProps) {
  const firstClass = el.classes.split(' ')[0];
  return (
    <header className="sel-head" title={[el.selector, el.text].filter(Boolean).join('\n')}>
      <code className="sel-name">
        {el.tag}
        {firstClass && <span>.{firstClass}</span>}
      </code>
      <span className="dims" title="The whole box, padding and border included">
        {Math.round(el.rect.width)}×{Math.round(el.rect.height)}
      </span>
      <button
        type="button"
        className="icon"
        onClick={onSelectParent}
        disabled={!el.ancestors.length}
        title="Select parent  ⇧↵"
        aria-label="Select parent"
      >
        <ParentIcon />
      </button>
      <button
        type="button"
        className="icon"
        onClick={onReset}
        disabled={!canReset}
        title="Reset this element"
        aria-label="Reset this element"
      >
        <ResetIcon />
      </button>
    </header>
  );
}

/** Where the page says the element is written, in a project whose dev build marks its elements (SPEC.md section 4). */
function SourceLine({ el }: { el: ElementSnapshot }) {
  const { source, sourceWithin } = placed(el);
  const place = source ?? sourceWithin;
  if (!place) return null;
  const what = source
    ? 'The page says this element is written here'
    : 'The page says the element around it is written here';
  return (
    <p className="sel-source" title={`${what}: ${place}`}>
      {source ? '' : 'in '}
      <code>{place}</code>
    </p>
  );
}

interface ScopeProps {
  scoped: boolean;
  device: string;
  onChange: (scoped: boolean) => void;
}

/** Whether edits apply at every width or only this device's range. */
function ScopeSwitch({ scoped, device, onChange }: ScopeProps) {
  return (
    <div className="scope" role="radiogroup" aria-label="Edits apply to">
      <button
        type="button"
        role="radio"
        aria-checked={!scoped}
        className={!scoped ? 'on' : ''}
        onClick={() => onChange(false)}
      >
        All widths
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={scoped}
        className={scoped ? 'on' : ''}
        onClick={() => onChange(true)}
        title="Only while the screen is in this device's width range"
      >
        {device} only
      </button>
    </div>
  );
}

export function SelectionPanel({
  el,
  name,
  copySignal,
  scale,
  changed,
  offScale,
  replaced,
  overridden = NONE,
  tokens,
  scope,
  device,
  onScopeChange,
  onChange,
  onSelectParent,
  onReset,
  readOnly = false,
  similar,
}: Props) {
  const group = {
    el,
    changed,
    onChange,
    warn: (prop: StyleProp) =>
      fieldWarning(
        partOfFont(prop, changed.has(prop), el.fontToken) ?? warningFor(prop, replaced, offScale, overridden),
        changed.has(prop) ? scale.passing?.(prop, el.classes) : null,
      ),
    colors: tokens.colors,
    sizes: tokens.sizes,
    opacities: tokens.opacities,
    step: (prop: StyleProp) => (v: number, s: number) => scale.step(prop, v, s),
  };
  const unread = unreadFields(el.unreadable ?? []);
  return (
    <section className="selection">
      <SelectionHead
        el={el}
        canReset={!readOnly && (changed.size > 0 || el.overridden.length > 0)}
        onSelectParent={onSelectParent}
        onReset={onReset}
      />
      <CopyName key={name} name={name} signal={copySignal} />
      <SourceLine el={el} />
      {readOnly ? (
        <p className="sel-readonly" role="note">
          {READ_ONLY}
        </p>
      ) : (
        <ScopeSwitch scoped={!!scope} device={device} onChange={onScopeChange} />
      )}
      {similar && <SimilarSection similar={similar} />}
      {unread && (
        <p className="sel-readonly sel-unread" role="note">
          {unread}
        </p>
      )}
      {/* A disabled fieldset turns off every control in it: nothing here can send a change. */}
      <fieldset className="sel-fields" disabled={readOnly}>
        <LayoutGroup {...group} />
        <TextGroup {...group} />
        <SpacingGroup {...group} />
        <AppearanceGroup {...group} />
        <BorderGroup {...group} />
        <ShadowGroup {...group} shadows={scale.shadows} />
      </fieldset>
    </section>
  );
}
