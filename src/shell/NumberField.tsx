import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';

interface Props {
  label: string;
  /** Computed CSS value, e.g. `16px` or `normal`. */
  value: string;
  onChange: (px: number) => void;
  /** Applies the framework scale's stepping (raw CSS: ±n). */
  step: (value: number, steps: number) => number;
  changed?: boolean;
  disabled?: boolean;
  title?: string;
}

const SCRUB_PX_PER_STEP = 4;

/**
 * A px value: type and press Enter, use ↑/↓ (Shift = ×10), or drag the label
 * sideways to scrub.
 */
export function NumberField({ label, value, onChange, step, changed, disabled, title }: Props) {
  const parsed = parseFloat(value);
  const numeric = Number.isFinite(parsed) ? round(parsed) : null;
  const [draft, setDraft] = useState<string | null>(null);
  const scrub = useRef<{ x: number; start: number; last: number } | null>(null);
  // The last value sent but not yet echoed back by the inspector, so fast
  // repeated steps build on each other instead of on the stale prop.
  const sent = useRef<number | null>(null);

  useEffect(() => {
    setDraft(null);
    sent.current = null;
  }, [value]);

  const emit = (n: number) => {
    sent.current = n;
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
    emit(step(sent.current ?? numeric ?? 0, dir * (e.shiftKey ? 10 : 1)));
  };

  const onPointerDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, start: numeric ?? 0, last: numeric ?? 0 };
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
    <label className={`field${changed ? ' is-changed' : ''}${disabled ? ' is-disabled' : ''}`} title={title}>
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
