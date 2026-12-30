import { useState } from 'react';
import type { StyleProp } from '../shared/protocol.ts';
import { tokenUse } from '../shared/tokens.ts';
import { fieldName } from './fieldName.ts';
import { LinkIcon } from './icons.tsx';
import { NumberField } from './NumberField.tsx';
import { CornerFields, RadiusField, useCornersOpen } from './RadiusField.tsx';
import { ColorField, type FieldProps, SelectField, ToggleField } from './StyleFields.tsx';
import { optionsOf, sizeApplies } from './styleProps.ts';
import { TokenHint } from './TokenHint.tsx';
import { fontTitle } from './tokenField.ts';
import type { TokenChoice } from './tokenRows.ts';

export interface GroupProps extends FieldProps {
  warn: (prop: StyleProp) => string | undefined;
  step: (prop: StyleProp) => (value: number, steps: number) => number;
  /** The page's colour tokens a colour field can be given. */
  colors: readonly TokenChoice[];
  /** The page's size tokens a number field takes. */
  sizes: readonly TokenChoice[];
  /** The page's opacity tokens, as percents. */
  opacities: readonly TokenChoice[];
  /** A last-seen snapshot: nothing is offered. */
  readOnly?: boolean;
}

const percent = (n: number) => Math.max(0, Math.min(100, n));

interface LengthProps extends GroupProps {
  prop: StyleProp;
  label: string;
  title?: string;
  /** Where stepping starts when the value isn't a number. */
  fallback?: number;
  disabled?: boolean;
}

/** A length that can also be typed over or scrubbed, on the framework's scale. */
function Length({ prop, label, title, fallback, disabled, el, changed, onChange, warn, step, sizes }: LengthProps) {
  return (
    <NumberField
      label={label}
      title={title ?? prop}
      name={fieldName(prop)}
      value={el.styles[prop]}
      fallback={fallback}
      disabled={disabled}
      onChange={(css) => onChange(prop, css)}
      step={step(prop)}
      changed={changed.has(prop)}
      warn={warn(prop)}
      token={el.tokens?.[prop]}
      choices={sizes}
      prop={prop}
    />
  );
}

/** The box itself: its size, whether it clips, and how it lays out what's in it. */
export function LayoutGroup(props: GroupProps) {
  const { el } = props;
  const sized = sizeApplies(el);
  const sizeTitle = (prop: string) =>
    sized
      ? `${prop}: the CSS property. The size beside the name is the whole box, padding and border included.`
      : `${prop}: does nothing on a ${el.display} element`;
  const isFlex = /flex/.test(el.display);
  return (
    <div className="group">
      <h3>Layout</h3>
      <div className="row three">
        <Length
          {...props}
          prop="width"
          label="W"
          title={sizeTitle('width')}
          disabled={!sized}
          fallback={Math.round(el.rect.width)}
        />
        <Length
          {...props}
          prop="height"
          label="H"
          title={sizeTitle('height')}
          disabled={!sized}
          fallback={Math.round(el.rect.height)}
        />
        <ToggleField
          {...props}
          prop="overflow"
          label="Clip"
          isOn={(v) => v !== 'visible'}
          on="hidden"
          off="visible"
          title="Clip what overflows this box"
        />
      </div>
      <div className="stack">
        <SelectField {...props} prop="display" label="Display" options={optionsOf('display')} />
        {isFlex && (
          <SelectField {...props} prop="flex-direction" label="Direction" options={optionsOf('flex-direction')} />
        )}
        {/flex|grid/.test(el.display) && (
          <>
            <SelectField {...props} prop="align-items" label="Align" options={optionsOf('align-items')} />
            <SelectField {...props} prop="justify-content" label="Justify" options={optionsOf('justify-content')} />
          </>
        )}
      </div>
    </div>
  );
}

interface WeightProps extends Pick<GroupProps, 'el' | 'changed' | 'onChange'> {
  /** A word beside it, where the choices alone don't say what they are (the bar at an element). */
  label?: string;
  title?: string;
}

/** Font weight as a compact choice with no label beside it; a value that isn't listed shows as it is. */
export function WeightField({ el, changed, onChange, label, title = 'font-weight' }: WeightProps) {
  const value = el.styles['font-weight'];
  const weights = Object.keys(optionsOf('font-weight'));
  return (
    <label className={`field${changed.has('font-weight') ? ' is-changed' : ''}`} title={title}>
      {label && <span className="field-word">{label}</span>}
      <select aria-label="Font weight" value={value} onChange={(e) => onChange('font-weight', e.target.value)}>
        {!weights.includes(value) && <option>{value}</option>}
        {weights.map((w) => (
          <option key={w}>{w}</option>
        ))}
      </select>
    </label>
  );
}

/** How the text reads: size, line height, weight and alignment. */
export function TextGroup(props: GroupProps) {
  const fontSize = Number.parseFloat(props.el.styles['font-size']) || 16;
  return (
    <div className="group">
      <h3 title={props.el.fontToken && fontTitle(props.el.fontToken)}>
        Text{props.el.fontToken && <code className="font-token"> {props.el.fontToken}</code>}
      </h3>
      <div className="row three">
        <Length {...props} prop="font-size" label="Size" />
        <Length
          {...props}
          prop="line-height"
          label="LH"
          title="line-height (px)"
          // `normal` is about 1.2× the font size; stepping starts there, not at 0.
          fallback={Math.round(fontSize * 1.2)}
        />
        <WeightField {...props} />
      </div>
      <div className="stack">
        <SelectField {...props} prop="text-align" label="Align" options={optionsOf('text-align')} />
      </div>
      <TokenHint group={props} props={['font-size', 'line-height']} />
    </div>
  );
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const SIDE_LABEL = { top: 'T', right: 'R', bottom: 'B', left: 'L' };

const SPACING: StyleProp[] = [
  ...SIDES.map((s) => `padding-${s}`),
  ...SIDES.map((s) => `margin-${s}`),
  'gap',
] as StyleProp[];

/** One row of four sides; with the link on, editing one side sets all four. */
export function Sides({ name, el, changed, warn, onChange, step, sizes }: GroupProps & { name: 'padding' | 'margin' }) {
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
            name={fieldName(prop)}
            value={el.styles[prop]}
            onChange={(css) => {
              for (const p of linked ? SIDES.map((s) => `${name}-${s}` as StyleProp) : [prop]) onChange(p, css);
            }}
            step={step(prop)}
            changed={changed.has(prop)}
            warn={warn(prop)}
            token={el.tokens?.[prop]}
            choices={sizes}
            prop={prop}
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

/** Space around the box, and between what's in it. */
export function SpacingGroup(props: GroupProps) {
  return (
    <div className="group">
      <h3>Spacing</h3>
      <Sides {...props} name="padding" />
      <Sides {...props} name="margin" />
      {/flex|grid/.test(props.el.display) && (
        <div className="sides">
          <span className="sides-label" title="gap">
            Gap
          </span>
          <Length {...props} prop="gap" label="" title="gap (row and column)" />
        </div>
      )}
      <TokenHint group={props} props={SPACING} />
    </div>
  );
}

/** Opacity reads and types as a percent, so its unit here isn't the CSS value's. */
function OpacityField({ el, changed, onChange, step, opacities }: GroupProps) {
  const opacity = Number.parseFloat(el.styles.opacity);
  return (
    <NumberField
      label="Opac"
      name="Opacity"
      title="opacity (percent)"
      value={String(Math.round((Number.isFinite(opacity) ? opacity : 1) * 100))}
      unit=""
      // A token is sent as it is: `var(--fade)`, not a percent.
      onChange={(css) => onChange('opacity', tokenUse(css) ? css : String(percent(Number.parseFloat(css)) / 100))}
      step={(v, s) => percent(step('opacity')(v, s))}
      changed={changed.has('opacity')}
      token={el.tokens?.opacity}
      choices={opacities}
    />
  );
}

const APPEARANCE: StyleProp[] = ['background-color', 'color', 'border-radius'];

/** How it looks: colours, corners, and whether it shows at all. */
export function AppearanceGroup(props: GroupProps) {
  const corners = useCornersOpen(props.el);
  return (
    <div className="group">
      <h3>Appearance</h3>
      <div className="stack">
        <ColorField {...props} prop="background-color" label="Fill" />
        <ColorField {...props} prop="color" label="Text" />
      </div>
      <div className="row two spaced">
        <OpacityField {...props} />
        <ToggleField
          {...props}
          prop="visibility"
          label="Show"
          isOn={(v) => v !== 'hidden'}
          on="visible"
          off="hidden"
          title="Show this element; hidden, it still takes up its space"
        />
      </div>
      {/* A row of its own: its two buttons and `Mixed` don't fit a third of a narrow panel. */}
      <RadiusField {...props} open={corners.open} onToggle={corners.toggle} />
      {corners.open && <CornerFields {...props} />}
      <TokenHint group={props} props={APPEARANCE} />
    </div>
  );
}
