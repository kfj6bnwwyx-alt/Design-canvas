import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { AlphaInput } from './AlphaInput.tsx';
import { sidesDiffer } from './borderShadow.ts';
import { pickedColor } from './colorFormat.ts';
import { alphaPercent, compactRgb, isTransparent, parseColor, wellHex, withAlpha } from './colors.ts';
import { TokenMenu } from './TokenMenu.tsx';
import { tokenTitle } from './tokenField.ts';
import type { TokenChoice } from './tokenRows.ts';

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
  /** A guardrail warning for the prop (it replaces a token): marks the field and joins its tooltip. */
  warn?: (prop: StyleProp) => string | undefined;
  /** The page's colour tokens, to choose one for the field; none, no button. */
  colors?: readonly TokenChoice[];
}

/**
 * A colour well with its value beside it, and its alpha in percent. Picking a
 * colour keeps the alpha the property had (over nothing at all it's opaque), and
 * the alpha can be set without picking: both are written as one colour. A colour
 * that can't be read without the page (`var()`, a name) has no alpha to change. Where the value comes from a token the
 * token's name is what is shown, the colour is in the tooltip, and a button beside it lists the page's colour tokens.
 */
export function ColorField({ prop, label, el, changed, onChange, warn, colors = [] }: ColorProps) {
  const warning = warn?.(prop);
  return (
    <ColorControl
      prop={prop}
      label={label}
      value={el.styles[prop]}
      token={el.tokens?.[prop]}
      changed={changed.has(prop)}
      warning={warning}
      colors={colors}
      sets={prop}
      onValue={(css) => onChange(prop, css)}
    />
  );
}

interface ControlProps {
  /** What names it, for the tooltip and the alpha field. */
  prop: string;
  /** What names the alpha field instead, where `prop` wouldn't read as a name. */
  alpha?: string;
  label: string;
  value: string;
  token?: string;
  changed: boolean;
  warning?: string;
  colors?: readonly TokenChoice[];
  /** The CSS property the field sets, which orders its list of tokens; `prop` is only words here. */
  sets?: string;
  onValue: (css: string) => void;
}

/** What the field reads: a token's name, `Mixed` where a border's sides differ, else the colour compactly. */
function shownColor(value: string, token: string | undefined): string {
  if (token) return token;
  if (sidesDiffer(value)) return 'Mixed';
  return isTransparent(value) ? 'None' : (compactRgb(value) ?? value);
}

export function ColorControl({
  prop,
  alpha,
  label,
  value,
  token,
  changed,
  warning,
  colors = [],
  sets,
  onValue,
}: ControlProps) {
  const kind = `${isTransparent(value) ? ' color is-none' : ' color'}${token ? ' has-token' : ''}`;
  return (
    <label
      className={`field${kind}${changed ? ' is-changed' : ''}${warning ? ' is-off-scale' : ''}`}
      title={[tokenTitle(prop, value, token), warning].filter(Boolean).join('\n')}
    >
      <span className="color-label">{label}</span>
      <input
        type="color"
        aria-label={label}
        value={wellHex(value) ?? '#000000'}
        onChange={(e) => onValue(pickedColor(e.target.value, value))}
      />
      <TokenMenu
        label={label}
        shown={shownColor(value, token)}
        options={colors}
        current={token}
        sets={sets}
        onPick={(name) => onValue(`var(${name})`)}
      />
      <AlphaInput
        prop={alpha ?? prop}
        percent={alphaPercent(value)}
        disabled={!parseColor(value) || isTransparent(value)}
        onChange={(percent) => onValue(withAlpha(value, percent / 100) ?? value)}
      />
    </label>
  );
}
