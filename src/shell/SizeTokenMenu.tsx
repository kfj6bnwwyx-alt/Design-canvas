import { type RefObject, useContext, useEffect, useRef, useState } from 'react';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { bySize, matching, SEARCH_FROM } from './sizeTokens.ts';
import { ChoiceName, choiceTitle, useClosedByMoving } from './TokenMenu.tsx';
import { rowsTall, type TokenChoice } from './tokenRows.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

const ROW = 26;
const AROUND = 10;
const SEARCH = 30;
const WIDTH = 200;
const TALLEST = 240;

/** Where the list goes for this button now, against the window: the panel it is in would clip it. */
export function sizeMenuSpot(button: HTMLElement, rows: number, searching: boolean, prefer?: MenuSide): MenuSpot {
  const wanted = Math.min(TALLEST, rows * ROW + AROUND + (searching ? SEARCH : 0));
  const view = { width: innerWidth, height: innerHeight };
  const spot = menuSpot(button.getBoundingClientRect(), wanted, view, WIDTH, prefer);
  return { ...spot, maxHeight: Math.min(spot.maxHeight, TALLEST) };
}

interface Props {
  /** What the field is called, for the screen reader. */
  label: string;
  options: readonly TokenChoice[];
  /** The token the field's value comes from now, ticked in the list. */
  current?: string;
  spot: MenuSpot | null;
  setSpot: (spot: MenuSpot | null) => void;
  /** The field's input, which takes the focus back when the list closes. */
  input: RefObject<HTMLInputElement | null>;
  /** The button, so the field can open the list from the keyboard. */
  button: RefObject<HTMLButtonElement | null>;
  onPick: (name: string) => void;
  /** Back to the plain value: offered while the field has a token. */
  onNone?: () => void;
}

function Rows({
  rows,
  current,
  pick,
}: {
  rows: readonly TokenChoice[];
  current?: string;
  pick: (name: string) => void;
}) {
  return rows.map(({ name, value, part }) => (
    <button
      type="button"
      key={name}
      role="menuitemradio"
      aria-checked={name === current}
      title={choiceTitle({ name, value, part })}
      onClick={() => pick(name)}
    >
      <ChoiceName name={name} part={part} />
      <span className="token-size">{value}</span>
      <span className="token-tick">{name === current ? '✓' : ''}</span>
    </button>
  ));
}

/** A small button beside a number field, and the list of the page's size tokens it opens, smallest first. */
export function SizeTokenMenu({ label, options, current, spot, setSpot, input, button, onPick, onNone }: Props) {
  const prefer = useContext(PreferredSide);
  const [query, setQuery] = useState('');
  const open = spot !== null;
  const sorted = bySize(options);
  const searching = sorted.length > SEARCH_FROM;
  const rows = searching ? matching(sorted, query) : sorted;
  const close = () => {
    // The keyboard goes on from the field, not from a button the list leaves behind.
    if (ref.current?.contains(document.activeElement)) input.current?.focus();
    setSpot(null);
  };
  const ref = useOutsideClose(open, close);
  useClosedByMoving(open, ref, () => setSpot(null));
  const onKeyDown = useMenuNav(ref, open);
  const search = useRef<HTMLInputElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open && !was.current) {
      setQuery('');
      // The list opened from the field's keys or the pointer: either way the keyboard starts inside it.
      const target =
        search.current ?? ref.current?.querySelector<HTMLElement>('[aria-checked="true"], [role^="menuitem"]');
      // The list is fixed against the window: scrolling to it would only close it.
      target?.focus({ preventScroll: true });
    }
    was.current = open;
  }, [open, ref]);
  if (!options.length) return null;
  const pick = (name: string) => {
    close();
    if (name !== current) onPick(name);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div className="size-token" ref={ref} onKeyDown={onKeyDown} onClick={(e) => e.preventDefault()}>
      <button
        type="button"
        ref={button}
        className="size-token-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} token`}
        title={`Use a size token for ${label.toLowerCase()} (Alt + ↓)`}
        onClick={(e) => setSpot(open ? null : sizeMenuSpot(e.currentTarget, rowsTall(rows) + 1, searching, prefer))}
      >
        <span aria-hidden="true">◇</span>
      </button>
      {open && (
        <div className="menu token-choices size-choices" role="menu" aria-label={`${label} tokens`} style={spot}>
          {searching && (
            <input
              ref={search}
              type="search"
              className="token-search"
              aria-label={`Search ${label.toLowerCase()} tokens`}
              placeholder="Search tokens"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {onNone && current && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onNone();
              }}
            >
              <span className="token-name">No token</span>
            </button>
          )}
          <Rows rows={rows} current={current} pick={pick} />
          {rows.length === 0 && <p className="token-none">No token matches</p>}
        </div>
      )}
    </div>
  );
}
