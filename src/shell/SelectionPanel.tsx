import type { ReactNode } from 'react';
import { placed, type Scope } from '../model/edits.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { BorderGroup, ShadowGroup } from './BorderShadow.tsx';
import { CopyName } from './CopyName.tsx';
import type { CopyAsk } from './copyAsk.ts';
import { type GroupInput, groupProps } from './elementFields.ts';
import { ParentIcon, ResetIcon } from './icons.tsx';
import { SimilarSection } from './SimilarSection.tsx';
import { AppearanceGroup, LayoutGroup, SpacingGroup, TextGroup } from './StyleGroups.tsx';
import { unreadFields } from './tokenField.ts';
import type { SimilarApi } from './useSimilar.ts';

interface Props extends GroupInput {
  /** Its readable name, copyable (SPEC.md section 1b). */
  name: string;
  copySignal: CopyAsk | null;
  /** Null: edits apply at all widths. Otherwise only at the current device's range. */
  scope: Scope | null;
  /** The current device, which a scoped edit is limited to. */
  device: string;
  onScopeChange: (scoped: boolean) => void;
  onSelectParent: () => void;
  onReset: () => void;
  /** Picked on a last-seen snapshot: its values are shown, and nothing can be changed (SPEC.md, "Last-seen snapshots"). */
  readOnly?: boolean;
  /** Outlining and counting what is like it. */
  similar?: SimilarApi;
  /** Whether it is a component, a one-off or neither (ComponentLabel.tsx). */
  label?: ReactNode;
}

/** Why a snapshot's values can't be changed. */
export const READ_ONLY =
  'Last-seen snapshot: its values are shown as they were, and can’t be changed. Edits wait for the app.';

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
    <div className="scope limits" role="radiogroup" aria-label="Edits apply to">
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
  overridden,
  radiusMedia,
  tokens,
  scope,
  device,
  onScopeChange,
  onChange,
  onSelectParent,
  onReset,
  readOnly = false,
  similar,
  label,
}: Props) {
  const fields = groupProps({ el, scale, changed, offScale, replaced, overridden, radiusMedia, tokens, onChange });
  const group = { ...fields, readOnly };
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
      {label}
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
