import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';
import { parseField, showField, stepPlain, stepStart, typedValue } from './fieldValue.ts';

interface Props {
  label: string;
  /** Computed CSS value, e.g. `16px`, `50%` or `normal`. */
  value: string;
  /** The new value as CSS, with its unit. */
  onChange: (css: string) => void;
  /** Applies the framework scale's stepping, in `unit` (raw CSS: ±n). */
  step: (value: number, steps: number) => number;
  /** The unit it shows bare and steps by scale; a value in any other unit shows it and steps by one. Default px. */
  unit?: string;
  /** Where stepping starts when `value` isn't a number (`normal` line height). Default 0. */
  fallback?: number;
  changed?: boolean;
  /** A guardrail warning (the value is off the scale): marks the field and joins its tooltip. */
  warn?: string;
  disabled?: boolean;
  title?: string;
}

const SCRUB_PX_PER_STEP = 4;

/**
 * A length or number: type and press Enter, use ↑/↓ (Shift = ×10), or drag the
 * label sideways to scrub. A typed unit is kept (`50%`, `1.5rem`).
 */
export function NumberField({
  label,
  value,
  onChange,
  step,
  unit: fieldUnit = 'px',
  fallback = 0,
  changed,
  warn,
  disabled,
  title,
}: Props) {
  const parsed = parseField(value);
  const unit = parsed?.unit || fieldUnit;
  const stepBy = unit === fieldUnit ? step : stepPlain;
  const shown = parsed ? showField(parsed, fieldUnit) : '';
  const [draft, setDraft] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(value);
  if (draftFor !== value) {
    setDraftFor(value);
    setDraft(null);
  }
  const scrub = useRef<{ x: number; start: number; last: number } | null>(null);
  // The last number sent and the prop it was based on: until the inspector
  // echoes it back, fast repeated steps build on it instead of the stale prop.
  const sent = useRef<{ n: number; base: string } | null>(null);
  const start = () => (sent.current?.base === value ? sent.current.n : stepStart(value, fallback));

  const send = (css: string, n: number) => {
    sent.current = { n, base: value };
    onChange(css);
  };
  const stepTo = (n: number) => send(`${n}${unit}`, n);

  const commit = () => {
    if (draft === null) return;
    const css = typedValue(draft, unit);
    setDraft(null);
    if (css !== null && css !== `${parsed?.n}${parsed?.unit}`) send(css, Number.parseFloat(css));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') return commit();
    if (e.key === 'Escape') return setDraft(null);
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    stepTo(stepBy(start(), dir * (e.shiftKey ? 10 : 1)));
  };

  const onPointerDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = stepStart(value, fallback);
    scrub.current = { x: e.clientX, start: from, last: from };
  };
  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    const s = scrub.current;
    if (!s) return;
    const steps = Math.trunc((e.clientX - s.x) / SCRUB_PX_PER_STEP) * (e.shiftKey ? 10 : 1);
    const next = stepBy(s.start, steps);
    if (next !== s.last) {
      s.last = next;
      stepTo(next);
    }
  };
  const onPointerUp = () => (scrub.current = null);

  return (
    <label
      className={`field${changed ? ' is-changed' : ''}${warn ? ' is-off-scale' : ''}${disabled ? ' is-disabled' : ''}`}
      title={[title, warn].filter(Boolean).join('\n')}
    >
      <span
        className="field-label"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {label}
      </span>
      <input
        type="text"
        inputMode="decimal"
        data-canvas-undo={draft === null ? 'true' : undefined}
        disabled={disabled}
        value={draft ?? shown}
        placeholder={parsed ? undefined : value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}
