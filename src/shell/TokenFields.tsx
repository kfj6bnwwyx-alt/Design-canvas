import { useState } from 'react';
import { tokenValueProblem } from '../shared/tokens.ts';
import { AlphaInput } from './AlphaInput.tsx';
import { alphaPercent, compactRgb, isTransparent, parseColor, pickedColor, wellHex, withAlpha } from './colors.ts';
import { parseField } from './fieldValue.ts';
import { NumberField } from './NumberField.tsx';
import { followsNote, type TokenRow, tokenStep } from './tokenRows.ts';
import { writeTriplet } from './tripletColors.ts';

interface FieldProps {
  row: TokenRow;
  /** Takes the value; gives the reason it can't be a token's, for the field to show, or nothing. */
  onChange: (value: string) => string | null | undefined;
}

/** A field's tooltip: the whole value, which a narrow field may cut off, and that typing over a reference writes a literal. */
const titleOf = (row: TokenRow): string =>
  [`${row.name}: ${row.value}`, row.follows && !row.edited ? followsNote(row.follows) : ''].filter(Boolean).join('\n');

/** A colour as a token writes it: `#rrggbb`, or `rgba()` when it isn't opaque; what can't be written compactly stays as it is. */
const written = (css: string | null, fallback: string): string => (css && (compactRgb(css) ?? css)) || fallback;

/** What a pick in the well makes of the token: a triplet as three numbers for its function, else a colour written compactly. */
function pickedValue(row: TokenRow, hex: string): string {
  const current = row.look ?? row.value;
  const picked = pickedColor(hex, current);
  const triplet = row.triplet && writeTriplet(row.triplet, picked, row.value);
  return triplet || written(picked, row.value);
}

/** A colour token: the well, the value beside it, and its alpha, written back in the notation a stylesheet would hold. */
export function TokenColor({ row, onChange }: FieldProps) {
  const { value, name } = row;
  // A name the browser knows or a triplet is painted as the colour it makes and shown as it was written.
  const paint = row.look ?? value;
  const note = titleOf(row);
  const shown = isTransparent(paint) ? 'None' : row.look ? value : (compactRgb(value) ?? value);
  return (
    <label className={`field color${row.edited ? ' is-changed' : ''}`} title={note}>
      <input
        type="color"
        aria-label={name}
        value={wellHex(paint) ?? '#000000'}
        onChange={(e) => onChange(pickedValue(row, e.target.value))}
      />
      <span className="color-value">{shown}</span>
      <AlphaInput
        prop={name}
        percent={alphaPercent(paint)}
        disabled={!parseColor(paint) || isTransparent(paint) || !!row.triplet}
        onChange={(percent) => onChange(written(withAlpha(paint, percent / 100), value))}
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
      withUnit
      step={tokenStep(row.value)}
      changed={row.edited}
      title={titleOf(row)}
      onChange={onChange}
    />
  );
}

/**
 * Any other value as text: type and press Enter or leave the field. A value that couldn't be a token's stays in the
 * field with the reason under it and is never recorded.
 */
export function TokenText({ row, onChange }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(row.value);
  if (draftFor !== row.value) {
    setDraftFor(row.value);
    setDraft(null);
    setProblem(null);
  }
  const drop = () => {
    setDraft(null);
    setProblem(null);
  };
  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (next === row.value) return drop();
    const why = tokenValueProblem(next) ?? onChange(next);
    if (why) return setProblem(why);
    drop();
  };
  const reason = `${row.name}-problem`;
  return (
    <div className="token-text">
      <label className={`field${row.edited ? ' is-changed' : ''}${problem ? ' is-invalid' : ''}`} title={titleOf(row)}>
        <input
          type="text"
          aria-label={row.name}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? reason : undefined}
          data-canvas-undo={draft === null ? 'true' : undefined}
          spellCheck={false}
          value={draft ?? row.value}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') drop();
          }}
        />
      </label>
      {problem && (
        <p className="token-problem" id={reason} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** The control for a token: by what its value is. A size with more than one part is text, as the stepper takes one number. */
export function TokenValue({ row, onChange }: FieldProps) {
  if (row.group === 'colors') return <TokenColor row={row} onChange={onChange} />;
  if (row.group === 'sizes' && parseField(row.value)) return <TokenNumber row={row} onChange={onChange} />;
  return <TokenText row={row} onChange={onChange} />;
}
