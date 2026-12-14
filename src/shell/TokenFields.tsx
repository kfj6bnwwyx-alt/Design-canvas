import { useState } from 'react';
import { isTokenValue } from '../shared/tokens.ts';
import { AlphaInput } from './AlphaInput.tsx';
import { alphaPercent, compactRgb, isTransparent, parseColor, pickedColor, wellHex, withAlpha } from './colors.ts';
import { parseField } from './fieldValue.ts';
import { NumberField } from './NumberField.tsx';
import { type TokenRow, tokenStep } from './tokenRows.ts';

interface FieldProps {
  row: TokenRow;
  onChange: (value: string) => void;
}

/** A colour as a token writes it: `#rrggbb`, or `rgba()` when it isn't opaque; what can't be written compactly stays as it is. */
const written = (css: string | null, fallback: string): string => (css && (compactRgb(css) ?? css)) || fallback;

/** A colour token: the well, the value beside it, and its alpha, written back in the notation a stylesheet would hold. */
export function TokenColor({ row, onChange }: FieldProps) {
  const { value, name } = row;
  const shown = isTransparent(value) ? 'None' : (compactRgb(value) ?? value);
  return (
    <label className={`field color${row.edited ? ' is-changed' : ''}`} title={`${name}: ${value}`}>
      <input
        type="color"
        aria-label={name}
        value={wellHex(value) ?? '#000000'}
        onChange={(e) => onChange(written(pickedColor(e.target.value, value), value))}
      />
      <span className="color-value">{shown}</span>
      <AlphaInput
        prop={name}
        percent={alphaPercent(value)}
        disabled={!parseColor(value) || isTransparent(value)}
        onChange={(percent) => onChange(written(withAlpha(value, percent / 100), value))}
      />
    </label>
  );
}

/** A size token that is one number: the panel's stepper, in the token's own unit, so `1.5rem` stays rem and `700` stays a number. */
export function TokenNumber({ row, onChange }: FieldProps) {
  const unit = parseField(row.value)?.unit ?? '';
  return (
    <NumberField
      label=""
      name={row.name}
      value={row.value}
      unit={unit}
      step={tokenStep(row.value)}
      changed={row.edited}
      title={`${row.name}: ${row.value}`}
      onChange={onChange}
    />
  );
}

/** Any other value as text: type and press Enter or leave the field. Something that couldn't stay one declaration is ignored. */
export function TokenText({ row, onChange }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(row.value);
  if (draftFor !== row.value) {
    setDraftFor(row.value);
    setDraft(null);
  }
  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    if (next !== row.value && isTokenValue(next)) onChange(next);
  };
  return (
    <label className={`field${row.edited ? ' is-changed' : ''}`} title={`${row.name}: ${row.value}`}>
      <input
        type="text"
        aria-label={row.name}
        data-canvas-undo={draft === null ? 'true' : undefined}
        spellCheck={false}
        value={draft ?? row.value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setDraft(null);
        }}
      />
    </label>
  );
}

/** The control for a token: by what its value is. A size with more than one part is text, as the stepper takes one number. */
export function TokenValue({ row, onChange }: FieldProps) {
  if (row.group === 'colors') return <TokenColor row={row} onChange={onChange} />;
  if (row.group === 'sizes' && parseField(row.value)) return <TokenNumber row={row} onChange={onChange} />;
  return <TokenText row={row} onChange={onChange} />;
}
