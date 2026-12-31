import { type RefObject, useContext, useEffect, useRef } from 'react';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { SizeTokenList } from './SizeTokenList.tsx';
import { bySize, SEARCH_FROM } from './sizeTokens.ts';
import { headingsOf, useClosedByMoving } from './TokenMenu.tsx';
import { elsewhereLast, rowsTall, type TokenChoice } from './tokenRows.ts';
import { scoped } from './tokenScope.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

const ROW = 26;
const AROUND = 10;
const SEARCH = 30;
const WIDTH = 200;
const TALLEST = 240;

/**
 * Where the list goes for this button now, against the window: the panel it is in would clip it. Every row is counted,
 * those under *Other sizes* too, so there is room for them to open.
 */
export function sizeMenuSpot(
  button: HTMLElement,
  options: readonly TokenChoice[],
  prop: string | undefined,
  prefer?: MenuSide,
): MenuSpot {
  // One for *No token*, and one for each heading where the tokens are in groups.
  const rows = rowsTall(options) + 1 + headingsOf(scoped(options, prop));
  const search = options.length > SEARCH_FROM ? SEARCH : 0;
  const wanted = Math.min(TALLEST, rows * ROW + AROUND + search);
  const view = { width: innerWidth, height: innerHeight };
  const spot = menuSpot(button.getBoundingClientRect(), wanted, view, WIDTH, prefer);
  return { ...spot, maxHeight: Math.min(spot.maxHeight, TALLEST) };
}

/** Scrolls the list, and only the list, so that the field's own token shows. */
function showTicked(wrapper: HTMLElement | null) {
  const list = wrapper?.querySelector<HTMLElement>('.size-choices');
  const row = list?.querySelector('[aria-checked="true"]');
  if (!list || !row) return;
  const past =
    row.getBoundingClientRect().bottom - (list.getBoundingClientRect().top + list.clientTop + list.clientHeight);
  if (past > 0) list.scrollTop += past;
}

/** What the keyboard starts on: the search, else the field's own token, else the first row. */
const firstTarget = (list: HTMLElement | null): HTMLElement | null | undefined =>
  list?.querySelector<HTMLElement>('input[type="search"]') ??
  list?.querySelector<HTMLElement>('[aria-checked="true"]') ??
  list?.querySelector<HTMLElement>('[role^="menuitem"]');

interface Props {
  /** What the field is called, for the screen reader. */
  label: string;
  options: readonly TokenChoice[];
  /** The CSS property the field sets; without it the list is one group. */
  prop?: string;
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

/** A small button beside a number field, and the list of the page's size tokens it opens, smallest first. */
export function SizeTokenMenu({ label, options, prop, current, spot, setSpot, input, button, onPick, onNone }: Props) {
  const prefer = useContext(PreferredSide);
  const open = spot !== null;
  const close = () => {
    // The keyboard goes on from the field, not from a button the list leaves behind.
    if (ref.current?.contains(document.activeElement)) input.current?.focus();
    setSpot(null);
  };
  const ref = useOutsideClose(open, close);
  useClosedByMoving(open, ref, () => setSpot(null));
  const onKeyDown = useMenuNav(ref, open);
  const was = useRef(false);
  useEffect(() => {
    // The list opened from the field's keys or the pointer: either way the keyboard starts inside it.
    // The list is fixed against the window: scrolling to it would only close it.
    if (open && !was.current) {
      firstTarget(ref.current)?.focus({ preventScroll: true });
      showTicked(ref.current);
    }
    was.current = open;
  }, [open, ref]);
  if (!options.length) return null;
  const pick = (name: string) => {
    close();
    if (name !== current) onPick(name);
  };
  const none = () => {
    close();
    onNone?.();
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
        onClick={(e) => setSpot(open ? null : sizeMenuSpot(e.currentTarget, options, prop, prefer))}
      >
        <span aria-hidden="true">◇</span>
      </button>
      {spot && (
        <SizeTokenList
          label={label}
          prop={prop}
          options={elsewhereLast(bySize(options))}
          current={current}
          spot={spot}
          pick={pick}
          onNone={onNone && none}
        />
      )}
    </div>
  );
}
