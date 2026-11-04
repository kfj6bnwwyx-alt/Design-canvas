import type { StyleProp } from '../shared/protocol.ts';
import { NumberField } from './NumberField.tsx';
import { ColorField, type FieldProps, SelectField, ToggleField } from './StyleFields.tsx';

export interface GroupProps extends FieldProps {
  warn: (prop: StyleProp) => string | undefined;
  step: (prop: StyleProp) => (value: number, steps: number) => number;
}

const DISPLAYS = {
  block: 'Block',
  'inline-block': 'Inline block',
  inline: 'Inline',
  flex: 'Flex',
  'inline-flex': 'Inline flex',
  grid: 'Grid',
};
const DIRECTIONS = {
  row: 'Row',
  column: 'Column',
  'row-reverse': 'Row, reversed',
  'column-reverse': 'Column, reversed',
};
const ALIGNS = {
  normal: 'Default',
  'flex-start': 'Start',
  center: 'Center',
  'flex-end': 'End',
  stretch: 'Stretch',
  baseline: 'Baseline',
};
const JUSTIFIES = {
  normal: 'Default',
  'flex-start': 'Start',
  center: 'Center',
  'flex-end': 'End',
  'space-between': 'Space between',
  'space-around': 'Space around',
  'space-evenly': 'Space evenly',
};
export const TEXT_ALIGNS = { start: 'Default', left: 'Left', center: 'Center', right: 'Right', justify: 'Justify' };

const OPACITY_STEP = 5;
const percent = (n: number) => Math.max(0, Math.min(100, n));

/** A px length that can also be typed over or scrubbed, on the framework's scale. */
function Length({ prop, label, el, changed, onChange, warn, step }: GroupProps & { prop: StyleProp; label: string }) {
  return (
    <NumberField
      label={label}
      title={prop}
      value={el.styles[prop]}
      onChange={(n) => onChange(prop, `${n}px`)}
      step={step(prop)}
      changed={changed.has(prop)}
      warn={warn(prop)}
    />
  );
}

/** The box itself: its size, whether it clips, and how it lays out what's in it. */
export function LayoutGroup(props: GroupProps) {
  const isFlex = /flex/.test(props.el.display);
  return (
    <div className="group">
      <h3>Layout</h3>
      <div className="row three">
        <Length {...props} prop="width" label="W" />
        <Length {...props} prop="height" label="H" />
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
        <SelectField {...props} prop="display" label="Display" options={DISPLAYS} />
        {isFlex && <SelectField {...props} prop="flex-direction" label="Direction" options={DIRECTIONS} />}
        {/flex|grid/.test(props.el.display) && (
          <>
            <SelectField {...props} prop="align-items" label="Align" options={ALIGNS} />
            <SelectField {...props} prop="justify-content" label="Justify" options={JUSTIFIES} />
          </>
        )}
      </div>
    </div>
  );
}

/** How it looks: colours, corners, and whether it shows at all. */
export function AppearanceGroup(props: GroupProps) {
  const { el, changed, onChange } = props;
  const opacity = Number.parseFloat(el.styles.opacity);
  return (
    <div className="group">
      <h3>Appearance</h3>
      <div className="stack">
        <ColorField {...props} prop="background-color" label="Fill" />
        <ColorField {...props} prop="color" label="Text" />
      </div>
      <div className="row three spaced">
        <NumberField
          label="%"
          title="opacity (percent)"
          value={String(Math.round((Number.isFinite(opacity) ? opacity : 1) * 100))}
          onChange={(n) => onChange('opacity', String(percent(n) / 100))}
          step={(v, s) => percent(v + s * OPACITY_STEP)}
          changed={changed.has('opacity')}
        />
        <Length {...props} prop="border-radius" label="R" />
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
    </div>
  );
}
