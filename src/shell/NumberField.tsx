import { type KeyboardEvent, type ReactNode, useContext, useRef, useState } from 'react';
import { useDraftCommit } from './draftCommit.ts';
import { fieldKey } from './fieldKeys.ts';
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
import { PreferredSide } from './menuSideContext.ts';
import type { MenuSpot } from './menuSpot.ts';
import { SizeTokenMenu, sizeMenuSpot } from './SizeTokenMenu.tsx';
import { fromToken, tokenEntry } from './tokenField.ts';
import type { TokenChoice } from './tokenRows.ts';
import { useFieldToken } from './useFieldToken.ts';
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
  /** The CSS property the field sets, which says which of its tokens are listed first. */
  prop?: string;
  /** Sides or corners differ: the field reads Mixed, and arrows and scrubbing leave them as they are. */
  mixed?: boolean;
  /** A value arrows and scrubbing would flatten (an oval corner): only typing and the token list change it. */
  stepless?: boolean;
  /** What stands for the label, where a picture says it better. */
  icon?: ReactNode;
}

/** The field's classes: what has changed, a warning on it, being off, and a token its value comes from. */
const fieldClasses = (f: { changed?: boolean; warn?: string; disabled?: boolean; token?: string }): string =>
  ['field', f.changed && 'is-changed', f.warn && 'is-off-scale', f.disabled && 'is-disabled', f.token && 'has-token']
    .filter(Boolean)
    .join(' ');

/** The value as the field reads it: a bare number, or with its unit when the field always shows it. */
function shownValue(parsed: ReturnType<typeof parseField>, withUnit: boolean | undefined, fieldUnit: string): string {
  if (!parsed) return '';
  return withUnit ? `${parsed.n}${parsed.unit}` : showField(parsed, fieldUnit);
}

/** What a value that is no one number reads as. */
function placeholderFor(value: string, read: boolean, mixed?: boolean): string | undefined {
  if (read) return undefined;
  return mixed ? 'Mixed' : value;
}

/** What the arrows do on a value from a token with others of its family. */
const stepHint = (family: string): string => `↑ ↓ go through the ${family} tokens; Alt + ↑ steps the value`;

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
  prop,
  mixed,
  stepless,
  icon,
}: Props) {
  // Arrows and scrubbing would flatten sides that differ, or an oval corner.
  const still = mixed || stepless;
  const names = choices.map((c) => c.name);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const prefer = useContext(PreferredSide);
  const tokens = useFieldToken(choices, token, value, onChange);
  const parsed = parseField(value);
  const unit = parsed?.unit || fieldUnit;
  const stepBy = unit === fieldUnit || withUnit ? step : stepPlain;
  const word = parsed && wordFor(parsed, fieldUnit, named);
  const shown = word || shownValue(parsed, withUnit, fieldUnit);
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
    tokens.forget();
    sent.remember(n);
    onChange(css);
  };
  const stepTo = (n: number) => send(`${n}${unit}`, n);
  const scrubbing = useScrubLabel({
    disabled: disabled || still,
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
      if (entry !== null && entry !== token) tokens.give(entry);
      return;
    }
    const atWord = typedWord(draft, named);
    const css = atWord === null ? typedValue(draft, unit) : `${atWord}${unit}`;
    setDraft(null);
    if (css !== null && css !== `${parsed?.n}${parsed?.unit}` && !(word && atWord !== null)) {
      send(css, Number.parseFloat(css));
    }
  };

  useDraftCommit(input, commit);

  const openMenu = () => button.current && setSpot(sizeMenuSpot(button.current, choices, prop, prefer));

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const key = fieldKey(e);
    if (key === 'commit') return commit();
    if (key === 'cancel') return setDraft(null);
    if (key === null) return;
    e.preventDefault();
    if (key === 'menu') return openMenu();
    if (still) return;
    // Along the token's family unless Alt is held; a token with no family goes on as a plain value.
    if (!key.alt && tokens.along(key.arrow)) return;
    stepTo(stepBy(start(), key.arrow * (key.shift ? 10 : 1)));
  };

  return (
    <label
      className={fieldClasses({ changed, warn, disabled, token })}
      title={[title, tokens.family && stepHint(tokens.family), token && fromToken(token), warn]
        .filter(Boolean)
        .join('\n')}
    >
      <span className="field-label" {...scrubbing}>
        {icon ?? label}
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
        placeholder={placeholderFor(value, !!parsed, mixed)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      <SizeTokenMenu
        label={name ?? title ?? label}
        options={choices}
        prop={prop}
        current={token}
        spot={spot}
        setSpot={setSpot}
        input={input}
        button={button}
        onPick={tokens.give}
        onNone={() => onChange(value)}
      />
    </label>
  );
}
