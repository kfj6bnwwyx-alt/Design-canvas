import { useContext, useEffect, useId, useState } from 'react';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { partNote, rowsTall, type TokenChoice } from './tokenRows.ts';
import { type Scoped, scoped } from './tokenScope.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

interface Props {
  /** What the field is called, for the screen reader. */
  label: string;
  /** The field's value as it reads: a token's name or a colour. It is the button, so the name keeps the field's width. */
  shown: string;
  /** The page's colour tokens, with what each comes to. None: no button. */
  options: readonly TokenChoice[];
  /** The token the field's value comes from now, ticked in the list. */
  current?: string;
  /** The CSS property the field sets, which says which colours come first. */
  sets?: string;
  onPick: (name: string) => void;
}

/** A row's height and the list's own padding and border, and what the stylesheet gives the list: its width and most height. */
const ROW = 26;
const AROUND = 10;
const WIDTH = 180;
const TALLEST = 220;

/** Where the list goes for this button now: against the window, since the panel it is in would clip it. */
function spotFor(button: HTMLElement, rows: number, prefer: MenuSide | undefined): MenuSpot {
  const wanted = Math.min(TALLEST, rows * ROW + AROUND);
  const view = { width: innerWidth, height: innerHeight };
  const spot = menuSpot(button.getBoundingClientRect(), wanted, view, WIDTH, prefer);
  return { ...spot, maxHeight: Math.min(spot.maxHeight, TALLEST) };
}

/**
 * Whether a scroll somewhere moves the button a list hangs from: the page or a scroller that holds the button. The
 * list's own scrolling doesn't, nor does a text field's, whose text scrolls inside it as it takes the focus.
 */
export function scrollMovesList(target: EventTarget | null, wrapper: HTMLElement | null): boolean {
  if (!wrapper) return false;
  if (target === wrapper.ownerDocument) return true;
  return target instanceof Element && target.contains(wrapper);
}

/** A list placed against the window is left behind when the panel scrolls or the window changes: it closes instead. */
export function useClosedByMoving(open: boolean, ref: { current: HTMLElement | null }, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onScroll = (e: Event) => {
      if (scrollMovesList(e.target, ref.current)) close();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  });
}

export const choiceTitle = ({ name, value, part }: TokenChoice): string =>
  `${name}: ${value}${part ? `, ${partNote(part)}` : ''}`;

/** A choice's name, over the part of the page it's set on when it's one only elements there have. */
export function ChoiceName({ name, part }: Pick<TokenChoice, 'name' | 'part'>) {
  if (!part) return <span className="token-name">{name}</span>;
  return (
    <span className="token-of-part">
      <span className="token-name">{name}</span>
      <span className="token-part">{partNote(part)}</span>
    </span>
  );
}

interface RowsProps {
  rows: readonly TokenChoice[];
  current?: string;
  pick: (name: string) => void;
}

function ColorRows({ rows, current, pick }: RowsProps) {
  return rows.map(({ name, value, part }) => (
    <button
      type="button"
      key={name}
      role="menuitemradio"
      aria-checked={name === current}
      title={choiceTitle({ name, value, part })}
      onClick={() => pick(name)}
    >
      <span className="token-swatch" style={{ background: value }} />
      <ChoiceName name={name} part={part} />
      <span className="token-tick">{name === current ? '✓' : ''}</span>
    </button>
  ));
}

/** The colours named for the field under one heading, and every other one under a second, both open. */
function ColorGroups({ groups, current, pick }: { groups: Scoped } & Omit<RowsProps, 'rows'>) {
  const id = useId();
  const parts = [
    { title: groups.title, rows: groups.fits },
    { title: groups.otherTitle, rows: groups.others },
  ];
  return parts.map(({ title, rows }, i) => (
    <div role="group" key={title} aria-labelledby={`${id}${i}`}>
      <p className="token-group" id={`${id}${i}`}>
        {title}
      </p>
      <ColorRows rows={rows} current={current} pick={pick} />
    </div>
  ));
}

/** A colour's value, which opens the list of the page's colour tokens and gives the field the one that is chosen. */
export function TokenMenu({ label, shown, options, current, sets, onPick }: Props) {
  const prefer = useContext(PreferredSide);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const open = spot !== null;
  const close = () => setSpot(null);
  const ref = useOutsideClose(open, close);
  useClosedByMoving(open, ref, close);
  const onKeyDown = useMenuNav(ref, open);
  if (!options.length) return <span className="color-value">{shown}</span>;
  const groups = scoped(options, sets);
  // A row for each of the two headings, where there are two groups.
  const rows = rowsTall(options) + (groups ? 2 : 0);
  const pick = (name: string) => {
    close();
    if (name !== current) onPick(name);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div
      className="token-menu"
      ref={ref}
      onKeyDown={onKeyDown}
      // Inside a field's label, whose click would otherwise open the colour well.
      onClick={(e) => e.preventDefault()}
    >
      <button
        type="button"
        className="token-pick"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} token, ${shown}`}
        title={`Use a colour token for ${label.toLowerCase()}`}
        onClick={(e) => setSpot(open ? null : spotFor(e.currentTarget, rows, prefer))}
      >
        <span className="color-value">{shown}</span>
      </button>
      {open && (
        <div className="menu token-choices" role="menu" aria-label={`${label} tokens`} style={spot}>
          {groups ? (
            <ColorGroups groups={groups} current={current} pick={pick} />
          ) : (
            <ColorRows rows={options} current={current} pick={pick} />
          )}
        </div>
      )}
    </div>
  );
}
