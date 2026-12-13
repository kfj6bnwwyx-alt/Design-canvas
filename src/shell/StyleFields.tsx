import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { AlphaInput } from './AlphaInput.tsx';
import { alphaPercent, compactRgb, isTransparent, parseColor, pickedColor, wellHex, withAlpha } from './colors.ts';

/** What every control in the panel needs to show a property and change it. */
export interface FieldProps {
  el: ElementSnapshot;
  changed: Set<string>;
  onChange: (prop: StyleProp, value: string) => void;
}

const fieldClass = (changed: Set<string>, prop: StyleProp, extra = '') =>
  `field${extra}${changed.has(prop) ? ' is-changed' : ''}`;

interface SelectProps extends FieldProps {
  prop: StyleProp;
  label: string;
  /** CSS value → what it's called. A value the element has that isn't here is shown as it is. */
  options: Record<string, string>;
}

/** A keyword property, as a choice with a label beside it. */
export function SelectField({ prop, label, options, el, changed, onChange }: SelectProps) {
  const value = el.styles[prop];
  return (
    <label className={fieldClass(changed, prop, ' labelled')} title={prop}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(prop, e.target.value)}>
        {!Object.hasOwn(options, value) && <option value={value}>{value}</option>}
        {Object.entries(options).map(([css, name]) => (
          <option key={css} value={css}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

interface ToggleProps extends FieldProps {
  prop: StyleProp;
  label: string;
  /** Whether a computed value counts as on. */
  isOn: (value: string) => boolean;
  on: string;
  off: string;
  title: string;
}

/** Something on or off, written to the property as one of two values. */
export function ToggleField({ prop, label, isOn, on, off, title, el, changed, onChange }: ToggleProps) {
  const checked = isOn(el.styles[prop]);
  return (
    <label className={fieldClass(changed, prop, ' toggle')} title={`${prop}: ${el.styles[prop]}. ${title}`}>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        onChange={() => onChange(prop, checked ? off : on)}
      />
      <span>{label}</span>
    </label>
  );
}

interface ColorProps extends FieldProps {
  prop: StyleProp;
  label: string;
}

/**
 * A colour well with its value beside it, and its alpha in percent. Picking a
 * colour keeps the alpha the property had (over nothing at all it's opaque), and
 * the alpha can be set without picking: both are written as one colour. A colour
 * that can't be read without the page (`var()`, a name) has no alpha to change.
 */
export function ColorField({ prop, label, el, changed, onChange }: ColorProps) {
  const value = el.styles[prop];
  const shown = isTransparent(value) ? 'None' : (compactRgb(value) ?? value);
  return (
    <label
      className={fieldClass(changed, prop, isTransparent(value) ? ' color is-none' : ' color')}
      title={`${prop}: ${value}`}
    >
      <span className="color-label">{label}</span>
      <input
        type="color"
        aria-label={label}
        value={wellHex(value) ?? '#000000'}
        onChange={(e) => onChange(prop, pickedColor(e.target.value, value))}
      />
      <span className="color-value">{shown}</span>
      <AlphaInput
        prop={prop}
        percent={alphaPercent(value)}
        disabled={!parseColor(value) || isTransparent(value)}
        onChange={(percent) => onChange(prop, withAlpha(value, percent / 100) ?? value)}
      />
    </label>
  );
}
