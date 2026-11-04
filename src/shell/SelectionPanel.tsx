import { useState } from 'react';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { CopyName } from './CopyName.tsx';
import type { Scope } from './edits.ts';
import { LinkIcon, ParentIcon, ResetIcon } from './icons.tsx';
import { NumberField } from './NumberField.tsx';
import { SelectField } from './StyleFields.tsx';
import { AppearanceGroup, LayoutGroup, TEXT_ALIGNS } from './StyleGroups.tsx';
import type { CssScale } from './scale.ts';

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
}

const OFF_SCALE = 'Off the scale: sent as an arbitrary value. Use ↑/↓ to snap back onto it.';
const WEIGHTS = ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const SIDE_LABEL = { top: 'T', right: 'R', bottom: 'B', left: 'L' };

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
}: Props) {
  const px = (prop: StyleProp) => (n: number) => onChange(prop, `${n}px`);
  const step = (prop: StyleProp) => (v: number, s: number) => scale.step(prop, v, s);
  const firstClass = el.classes.split(' ')[0];
  const warn = (prop: StyleProp) => (offScale.has(prop) ? OFF_SCALE : undefined);
  const group = { el, changed, onChange, warn, step };

  return (
    <section className="selection">
      <header className="sel-head" title={[el.selector, el.text].filter(Boolean).join('\n')}>
        <code className="sel-name">
          {el.tag}
          {firstClass && <span>.{firstClass}</span>}
        </code>
        <span className="dims">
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
          disabled={!changed.size && !el.overridden.length}
          title="Reset this element"
          aria-label="Reset this element"
        >
          <ResetIcon />
        </button>
      </header>
      <CopyName key={name} name={name} signal={copySignal} />

      <div className="scope" role="radiogroup" aria-label="Edits apply to">
        <button
          type="button"
          role="radio"
          aria-checked={!scope}
          className={!scope ? 'on' : ''}
          onClick={() => onScopeChange(false)}
        >
          All widths
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!!scope}
          className={scope ? 'on' : ''}
          onClick={() => onScopeChange(true)}
          title="Only while the frame is in this device's width range"
        >
          {device} only
        </button>
      </div>

      <LayoutGroup {...group} />

      <div className="group">
        <h3>Text</h3>
        <div className="row three">
          <NumberField
            label="Size"
            value={el.styles['font-size']}
            onChange={px('font-size')}
            step={step('font-size')}
            changed={changed.has('font-size')}
            warn={warn('font-size')}
            title="font-size"
          />
          <NumberField
            label="LH"
            value={el.styles['line-height']}
            // `normal` is about 1.2× the font size; stepping starts there, not at 0.
            fallback={Math.round((parseFloat(el.styles['font-size']) || 16) * 1.2)}
            onChange={px('line-height')}
            step={step('line-height')}
            changed={changed.has('line-height')}
            warn={warn('line-height')}
            title="line-height (px)"
          />
          <label className={`field${changed.has('font-weight') ? ' is-changed' : ''}`} title="font-weight">
            <select value={el.styles['font-weight']} onChange={(e) => onChange('font-weight', e.target.value)}>
              {!WEIGHTS.includes(el.styles['font-weight']) && <option>{el.styles['font-weight']}</option>}
              {WEIGHTS.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="stack">
          <SelectField {...group} prop="text-align" label="Align" options={TEXT_ALIGNS} />
        </div>
      </div>

      <div className="group">
        <h3>Spacing</h3>
        <Sides name="padding" el={el} changed={changed} warn={warn} onChange={onChange} step={step} />
        <Sides name="margin" el={el} changed={changed} warn={warn} onChange={onChange} step={step} />
        {/flex|grid/.test(el.display) && (
          <div className="sides">
            <span className="sides-label" title="gap">
              Gap
            </span>
            <NumberField
              label=""
              value={el.styles.gap}
              onChange={px('gap')}
              step={step('gap')}
              changed={changed.has('gap')}
              warn={warn('gap')}
              title="gap (row and column)"
            />
          </div>
        )}
      </div>

      <AppearanceGroup {...group} />
    </section>
  );
}

interface SidesProps {
  name: 'padding' | 'margin';
  el: ElementSnapshot;
  changed: Set<string>;
  warn: (prop: StyleProp) => string | undefined;
  onChange: (prop: StyleProp, value: string) => void;
  step: (prop: StyleProp) => (v: number, s: number) => number;
}

/** One row of four sides; with the link on, editing one side sets all four. */
function Sides({ name, el, changed, warn, onChange, step }: SidesProps) {
  const [linked, setLinked] = useState(false);
  return (
    <div className="sides">
      <span className={`sides-label ${name}`} title={name}>
        {name === 'padding' ? 'Pad' : 'Mar'}
      </span>
      {SIDES.map((side) => {
        const prop = `${name}-${side}` as StyleProp;
        return (
          <NumberField
            key={side}
            label={SIDE_LABEL[side]}
            title={prop}
            value={el.styles[prop]}
            onChange={(n) => {
              for (const p of linked ? SIDES.map((s) => `${name}-${s}` as StyleProp) : [prop]) onChange(p, `${n}px`);
            }}
            step={step(prop)}
            changed={changed.has(prop)}
            warn={warn(prop)}
          />
        );
      })}
      <button
        type="button"
        className={`icon link${linked ? ' on' : ''}`}
        onClick={() => setLinked(!linked)}
        title={linked ? 'Sides linked' : 'Link all four sides'}
        aria-pressed={linked}
        aria-label="Link sides"
      >
        <LinkIcon />
      </button>
    </div>
  );
}
