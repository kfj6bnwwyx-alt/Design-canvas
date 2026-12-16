import { type KeyboardEvent, useRef, useState } from 'react';
import {
  type Named,
  parseField,
  showField,
  stepPlain,
  stepStartNamed,
  typedValue,
  typedWord,
  wordFor,
} from './fieldValue.ts';
import type { MenuSpot } from './menuSpot.ts';
import { SizeTokenMenu, sizeMenuSpot } from './SizeTokenMenu.tsx';
import { SEARCH_FROM } from './sizeTokens.ts';
import { fromToken, tokenEntry } from './tokenField.ts';
import type { TokenChoice } from './tokenRows.ts';
import { useScrubLabel } from './useScrubLabel.ts';
import { useSentValue } from './useSentValue.ts';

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
  /** What a screen reader says for the field, when the label is an abbreviation (`W`) or empty. */
  name?: string;
  /** A value past this reads as a word (`full` for a corner radius), and typing the word is that value. */
  named?: Named;
  /** Show the unit always, even the field's own, and step by `step` in any unit: for a value that keeps the unit it was written in. */
  withUnit?: boolean;
  /** The token the value comes from: the field is marked, and says so in its tooltip and to a screen reader. */
  token?: string;
  /** The page's tokens this field takes by name: typing one (`--card-pad`) and pressing Enter gives it `var(--card-pad)`. */
  choices?: readonly TokenChoice[];
}

/** The field's classes: what has changed, a warning on it, being off, and a token its value comes from. */
const fieldClasses = (f: { changed?: boolean; warn?: string; disabled?: boolean; token?: string }): string =>
  ['field', f.changed && 'is-changed', f.warn && 'is-off-scale', f.disabled && 'is-disabled', f.token && 'has-token']
    .filter(Boolean)
    .join(' ');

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
  name,
  named,
  withUnit,
  token,
  choices = [],
}: Props) {
  const names = choices.map((c) => c.name);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const parsed = parseField(value);
  const unit = parsed?.unit || fieldUnit;
  const stepBy = unit === fieldUnit || withUnit ? step : stepPlain;
  const word = parsed && wordFor(parsed, fieldUnit, named);
  const shown = word || (parsed ? (withUnit ? `${parsed.n}${parsed.unit}` : showField(parsed, fieldUnit)) : '');
  const [draft, setDraft] = useState<string | null>(null);
  // A typed draft is dropped when the value changes underneath it.
  const [draftFor, setDraftFor] = useState(value);
  if (draftFor !== value) {
    setDraftFor(value);
    setDraft(null);
  }
  const sent = useSentValue(value);
  const start = () => sent.start(() => stepStartNamed(value, fallback, named));

  const send = (css: string, n: number) => {
    sent.remember(n);
    onChange(css);
  };
  const stepTo = (n: number) => send(`${n}${unit}`, n);
  const scrubbing = useScrubLabel({
    disabled,
    from: () => stepStartNamed(value, fallback, named),
    stepBy,
    onStep: stepTo,
  });

  const commit = () => {
    if (draft === null) return;
    const entry = tokenEntry(draft, names);
    if (entry !== undefined) {
      // A token of the page is the value; any other name is no more than an entry the field can't read.
      setDraft(null);
      if (entry !== null && entry !== token) onChange(`var(${entry})`);
      return;
    }
    const atWord = typedWord(draft, named);
    const css = atWord === null ? typedValue(draft, unit) : `${atWord}${unit}`;
    setDraft(null);
    if (css !== null && css !== `${parsed?.n}${parsed?.unit}` && !(word && atWord !== null)) {
      send(css, Number.parseFloat(css));
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && e.altKey && button.current) {
      e.preventDefault();
      return setSpot(sizeMenuSpot(button.current, choices.length + 1, choices.length > SEARCH_FROM));
    }
    if (e.key === 'Enter') return commit();
    if (e.key === 'Escape') return setDraft(null);
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    stepTo(stepBy(start(), dir * (e.shiftKey ? 10 : 1)));
  };

  return (
    <label
      className={fieldClasses({ changed, warn, disabled, token })}
      title={[title, token && fromToken(token), warn].filter(Boolean).join('\n')}
    >
      <span className="field-label" {...scrubbing}>
        {label}
      </span>
      <input
        type="text"
        aria-label={name}
        aria-description={token && fromToken(token)}
        ref={input}
        inputMode="decimal"
        data-canvas-undo={draft === null ? 'true' : undefined}
        disabled={disabled}
        value={draft ?? shown}
        placeholder={parsed ? undefined : value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      <SizeTokenMenu
        label={name ?? title ?? label}
        options={choices}
        current={token}
        spot={spot}
        setSpot={setSpot}
        input={input}
        button={button}
        onPick={(picked) => onChange(`var(${picked})`)}
        onNone={() => onChange(value)}
      />
    </label>
  );
}
