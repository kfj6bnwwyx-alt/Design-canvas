import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { CopyName } from './CopyName.tsx';
import type { Scope } from './edits.ts';
import { ParentIcon, ResetIcon } from './icons.tsx';
import { AppearanceGroup, LayoutGroup, SpacingGroup, TextGroup } from './StyleGroups.tsx';
import type { CssScale } from './scaleCore.ts';

interface Props {
  el: ElementSnapshot;
  /** Its readable name, copyable (SPEC.md section 1b). */
  name: string;
  copySignal: number;
  scale: CssScale;
  /** Props with a pending change on this element. */
  changed: Set<string>;
  /** Changed props whose new value is off the framework's scale. */
  offScale: Set<string>;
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
}

/** Why a snapshot's values can't be changed. */
export const READ_ONLY =
  'Last-seen snapshot: its values are shown as they were, and can’t be changed. Edits wait for the app.';

const OFF_SCALE = 'Off the scale: sent as an arbitrary value. Use ↑/↓ to snap back onto it.';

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
  scope,
  device,
  onScopeChange,
  onChange,
  onSelectParent,
  onReset,
  readOnly = false,
}: Props) {
  const group = {
    el,
    changed,
    onChange,
    warn: (prop: StyleProp) => (offScale.has(prop) ? OFF_SCALE : undefined),
    step: (prop: StyleProp) => (v: number, s: number) => scale.step(prop, v, s),
  };
  return (
    <section className="selection">
      <SelectionHead
        el={el}
        canReset={!readOnly && (changed.size > 0 || el.overridden.length > 0)}
        onSelectParent={onSelectParent}
        onReset={onReset}
      />
      <CopyName key={name} name={name} signal={copySignal} />
      {readOnly ? (
        <p className="sel-readonly" role="note">
          {READ_ONLY}
        </p>
      ) : (
        <ScopeSwitch scoped={!!scope} device={device} onChange={onScopeChange} />
      )}
      {/* A disabled fieldset turns off every control in it: nothing here can send a change. */}
      <fieldset className="sel-fields" disabled={readOnly}>
        <LayoutGroup {...group} />
        <TextGroup {...group} />
        <SpacingGroup {...group} />
        <AppearanceGroup {...group} />
      </fieldset>
    </section>
  );
}
