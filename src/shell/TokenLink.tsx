import { useEffect, useRef, useState } from 'react';
import { type MenuSpot, menuSpot } from './menuSpot.ts';
import { useClosedByMoving } from './TokenMenu.tsx';
import { linkProblem } from './tokenLinks.ts';
import type { TokenChoice, TokenRow } from './tokenRows.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

interface Props {
  /** A token declared as a value of its own: a colour, or a size of one number. */
  row: TokenRow;
  /** The page's tokens of the same kind, to point it at. */
  choices: readonly TokenChoice[];
  /** Point the token at another, given by name: the reason it can't, or nothing. */
  onChange: (value: string) => string | null | undefined;
}

const ROW = 26;
const AROUND = 10;
const TYPED = 34;
const WIDTH = 200;
const TALLEST = 260;

function spotFor(button: HTMLElement, rows: number): MenuSpot {
  const wanted = Math.min(TALLEST, rows * ROW + AROUND + TYPED);
  const spot = menuSpot(button.getBoundingClientRect(), wanted, { width: innerWidth, height: innerHeight }, WIDTH);
  return { ...spot, maxHeight: Math.min(spot.maxHeight, TALLEST) };
}

/**
 * Beside a literal token's name: an arrow, *Point at a token*, which opens the page's tokens of its kind and a field to type a
 * name in. A token that is none of the page's, or that would lead back here, is refused with the reason and the list
 * stays open.
 */
export function TokenLink({ row, choices, onChange }: Props) {
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const open = spot !== null;
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const close = () => {
    if (ref.current?.contains(document.activeElement)) button.current?.focus();
    setSpot(null);
  };
  const ref = useOutsideClose(open, close);
  useClosedByMoving(open, ref, () => setSpot(null));
  const onKeyDown = useMenuNav(ref, open);
  useEffect(() => {
    if (!open) return;
    setTyped('');
    setProblem(null);
    field.current?.focus({ preventScroll: true });
  }, [open]);
  const point = (name: string) => {
    const why = linkProblem(name) ?? onChange(name.trim());
    if (why) return setProblem(why);
    close();
  };
  const reason = `${row.name}-link-problem`;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the field and rows inside, which have the focus
    <div className="token-link" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={button}
        className="token-link-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Point ${row.name} at a token`}
        title={`Point ${row.name} at another token, so it takes that one’s value`}
        onClick={(e) => setSpot(open ? null : spotFor(e.currentTarget, choices.length))}
      >
        <span aria-hidden="true">→</span>
      </button>
      {open && (
        <div className="menu token-choices link-choices" role="menu" aria-label={`Point ${row.name} at`} style={spot}>
          <input
            ref={field}
            type="text"
            className="token-search"
            aria-label={`Token for ${row.name} to point at`}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? reason : undefined}
            placeholder="--token-name"
            spellCheck={false}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setProblem(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && typed.trim()) point(typed);
            }}
          />
          {problem && (
            <p className="token-problem" id={reason} role="alert">
              {problem}
            </p>
          )}
          {choices.map(({ name, value }) => (
            <button type="button" key={name} role="menuitem" title={`${name}: ${value}`} onClick={() => point(name)}>
              {row.group === 'colors' && <span className="token-swatch" style={{ background: value }} />}
              <span className="token-name">{name}</span>
              {row.group !== 'colors' && <span className="token-size">{value}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
