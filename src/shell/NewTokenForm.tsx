// A new colour token: its name and its colour (docs/plan-controls-step-4.md). Under the list's +, it sits in the panel;
// from a field it takes the place of the field's token list (`spot`).

import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { holdsDraft } from './barFocus.ts';
import { ColorPicker } from './ColorPicker.tsx';
import { writeColor } from './colorFormat.ts';
import type { MenuSpot } from './menuSpot.ts';
import { cleanName, nameNote, namePrefix, nameProblem, newTokenFormat, pointerValue } from './newToken.ts';
import type { NewTokens } from './newTokenContext.ts';
import { toOklch } from './oklch.ts';
import './NewTokenForm.css';

/** Where a new token's colour starts when it isn't made from one. */
const START = 'oklch(0.6 0.15 250)';

interface Props {
  /** The colour it is made from. */
  color?: string;
  tokens: NewTokens;
  /** The token is recorded: called in the same turn, so what is done with it is one step of undo. */
  onAdded?: (name: string) => void;
  onClose: () => void;
  spot?: MenuSpot;
}

/** The name as typed, and why it can't be used: said once something is typed, or as `add` answers. */
function useName({ home, taken }: NewTokens) {
  const [prefix] = useState(() => namePrefix(home));
  const [typed, setTyped] = useState(prefix);
  const [refused, setRefused] = useState<string | null>(null);
  const name = cleanName(typed);
  const touched = typed !== prefix;
  const problem = (touched ? nameProblem(name, home, taken) : null) ?? refused;
  return {
    typed,
    name,
    problem,
    note: problem ? null : nameNote(name, home),
    ready: touched && !problem,
    type: (next: string) => {
      setTyped(next);
      setRefused(null);
    },
    refuse: setRefused,
  };
}

/** One question to the canvas at a time; `open` says the form is still there to hear the answer. */
function useAsking() {
  const [waiting, setWaiting] = useState(false);
  const here = useRef(true);
  const asked = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const send = async (ask: (open: () => boolean) => Promise<void>) => {
    // The state is a render behind a second press made in the same turn.
    if (asked.current) return;
    asked.current = true;
    setWaiting(true);
    try {
      await ask(() => here.current);
    } finally {
      asked.current = false;
      if (here.current) setWaiting(false);
    }
  };
  return { waiting, send };
}

/** What the new token is: a colour of its own, or another token by another name. */
function useValue({ color, tokens }: Pick<Props, 'color' | 'tokens'>, name: string) {
  const [format] = useState(() => newTokenFormat(tokens.home));
  const [colour, setColour] = useState(() => {
    const from = (color && toOklch(color)) || toOklch(START);
    return from ? writeColor(from, format) : START;
  });
  const [kind, setKind] = useState<'color' | 'token'>('color');
  const [target, setTarget] = useState('');
  const pointer = kind === 'token' ? pointerValue(name, target, tokens.home) : null;
  return {
    format,
    colour,
    setColour,
    kind,
    setKind,
    target,
    setTarget,
    /** Said once something is typed. */
    problem: pointer && 'problem' in pointer && target.trim() ? pointer.problem : null,
    /** What Add records; null while there's nothing to. */
    value: pointer ? ('to' in pointer ? pointer.to : null) : colour,
  };
}

const KINDS = [
  ['color', 'A colour'],
  ['token', 'Another token'],
] as const;

interface ValueProps {
  value: ReturnType<typeof useValue>;
  colors: readonly string[];
  onEnter: () => void;
}

/** The choice between the two, and the picker or the name of the token pointed at. */
function ValueFields({ value, colors, onEnter }: ValueProps) {
  const id = useId();
  const { kind, setKind, format, colour, setColour, target, setTarget, problem } = value;
  return (
    <>
      <div className="new-token-kind" role="radiogroup" aria-label="The token is">
        {KINDS.map(([which, words]) => (
          <label key={which}>
            <input
              type="radio"
              name={`${id}kind`}
              value={which}
              checked={kind === which}
              onChange={() => setKind(which)}
            />
            {words}
          </label>
        ))}
      </div>
      {kind === 'color' ? (
        <ColorPicker
          label="New token colour"
          value={colour}
          format={format}
          alpha
          onValue={setColour}
          onFormat={setColour}
        />
      ) : (
        <label className="new-token-name new-token-target">
          <span>Points at</span>
          <input
            type="text"
            spellCheck={false}
            autoComplete="off"
            list={`${id}colors`}
            placeholder="--name"
            aria-invalid={problem ? true : undefined}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              onEnter();
            }}
          />
          <datalist id={`${id}colors`}>
            {colors.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
      )}
      {problem && (
        <p className="new-token-problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

export function NewTokenForm({ color, tokens, onAdded, onClose, spot }: Props) {
  const field = useName(tokens);
  const value = useValue({ color, tokens }, field.name);
  const [unread] = useState(() => (color && !toOklch(color) ? color : null));
  const input = useRef<HTMLInputElement>(null);
  const reason = useId();
  const dialog = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the form opens; where it sits doesn't change
  useLayoutEffect(() => {
    const el = input.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
    // In the list it sits in the panel's own scroll, which may leave its foot off screen.
    if (!spot) dialog.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const { waiting, send } = useAsking();
  const submit = () => {
    const to = value.value;
    if (!field.ready || to === null || waiting) return;
    void send(async (open) => {
      const why = await tokens.add(field.name, to, () => onAdded?.(field.name), open);
      if (!open()) return;
      if (why) return field.refuse(why);
      onClose();
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Esc in a colour being typed discards that first.
    if (e.key !== 'Escape' || holdsColorDraft(e.currentTarget, e.target as Element)) return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
  };
  return (
    <div
      ref={dialog}
      className="new-token"
      role="dialog"
      aria-label="New colour token"
      title=""
      style={spot}
      onKeyDown={onKeyDown}
    >
      <label className="new-token-name">
        <span>Name</span>
        <input
          ref={input}
          className="new-token-input"
          type="text"
          spellCheck={false}
          autoComplete="off"
          aria-invalid={field.problem ? true : undefined}
          aria-describedby={field.problem ? reason : undefined}
          value={field.typed}
          onChange={(e) => field.type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            submit();
          }}
        />
      </label>
      {field.problem && (
        <p className="new-token-problem" id={reason} role="alert">
          {field.problem}
        </p>
      )}
      {unread && (
        <p className="new-token-note">The canvas can’t read {unread}, so this starts from a blue of its own.</p>
      )}
      {field.note && <p className="new-token-note">{field.note}</p>}
      <ValueFields
        value={value}
        colors={tokens.home.rows.filter((r) => r.group === 'colors').map((r) => r.name)}
        onEnter={submit}
      />
      <div className="new-token-foot">
        <button type="button" className="new-token-cancel" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="new-token-add"
          disabled={!field.ready || value.value === null || waiting}
          onClick={submit}
        >
          Add token
        </button>
      </div>
    </div>
  );
}

/** Whether `at` is the picker's text box with something typed and not yet taken. */
export const holdsColorDraft = (within: Element | null, at: Element | null): boolean =>
  !!at?.classList.contains('picker-text') && holdsDraft(within, at);
