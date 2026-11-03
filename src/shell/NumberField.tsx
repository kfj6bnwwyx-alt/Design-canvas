import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';

interface Props {
  label: string;
  /** Computed CSS value, e.g. `16px` or `normal`. */
  value: string;
  onChange: (px: number) => void;
  /** Applies the framework scale's stepping (raw CSS: ±n). */
  step: (value: number, steps: number) => number;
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
 * A px value: type and press Enter, use ↑/↓ (Shift = ×10), or drag the label
 * sideways to scrub.
 */
export function NumberField({ label, value, onChange, step, fallback = 0, changed, warn, disabled, title }: Props) {
  const parsed = parseFloat(value);
  const numeric = Number.isFinite(parsed) ? round(parsed) : null;
  const [draft, setDraft] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(value);
  if (draftFor !== value) {
    setDraftFor(value);
    setDraft(null);
  }
  const scrub = useRef<{ x: number; start: number; last: number } | null>(null);
  // The last value sent and the prop it was based on: until the inspector
  // echoes it back, fast repeated steps build on it instead of the stale prop.
  const sent = useRef<{ n: number; base: string } | null>(null);
  const current = () => (sent.current?.base === value ? sent.current.n : numeric);

  const emit = (n: number) => {
    sent.current = { n, base: value };
    onChange(n);
  };

  const commit = () => {
    if (draft === null) return;
    const n = parseFloat(draft);
    setDraft(null);
    if (Number.isFinite(n) && n !== numeric) emit(n);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') return commit();
    if (e.key === 'Escape') return setDraft(null);
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    emit(step(current() ?? fallback, dir * (e.shiftKey ? 10 : 1)));
  };

  const onPointerDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, start: numeric ?? fallback, last: numeric ?? fallback };
  };
  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    const s = scrub.current;
    if (!s) return;
    const steps = Math.trunc((e.clientX - s.x) / SCRUB_PX_PER_STEP) * (e.shiftKey ? 10 : 1);
    const next = step(s.start, steps);
    if (next !== s.last) {
      s.last = next;
      emit(next);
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
        value={draft ?? (numeric === null ? '' : String(numeric))}
        placeholder={numeric === null ? value : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
