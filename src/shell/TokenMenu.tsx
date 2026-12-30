import { useContext, useEffect, useId, useState } from 'react';
import { PreferredSide } from './menuSideContext.ts';
import { type MenuSide, type MenuSpot, menuSpot } from './menuSpot.ts';
import { holdsColorDraft, NewTokenForm } from './NewTokenForm.tsx';
import { NewTokenContext } from './newTokenContext.ts';
import { partNote, rowsTall, type TokenChoice } from './tokenRows.ts';
import { colorSections, type Scoped, scoped } from './tokenScope.ts';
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
  /** The field's colour, to make a new token from. */
  color?: string;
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

/** What a choice says of itself besides its value: the part of the page it's set on, or the token it points at. */
const noteOf = ({ part, pointsAt }: Pick<TokenChoice, 'part' | 'pointsAt'>): string | null => {
  if (part) return partNote(part);
  return pointsAt ? `→ ${pointsAt}` : null;
};

export const choiceTitle = (c: TokenChoice): string => {
  const note = noteOf(c);
  return `${c.name}: ${c.value}${note ? `, ${note}` : ''}${c.elsewhere ? '. Not on this page' : ''}`;
};

/** A choice's name, over its second line when it has one. That it is another page's comes first: the line may be cut. */
export function ChoiceName({
  name,
  part,
  pointsAt,
  elsewhere,
}: Pick<TokenChoice, 'name' | 'part' | 'pointsAt' | 'elsewhere'>) {
  const note = [elsewhere && 'Not on this page', noteOf({ part, pointsAt })].filter(Boolean).join(' · ');
  if (!note) return <span className="token-name">{name}</span>;
  return (
    <span className="token-of-part">
      <span className="token-name">{name}</span>
      <span className="token-part">{note}</span>
    </span>
  );
}

interface RowsProps {
  rows: readonly TokenChoice[];
  current?: string;
  pick: (name: string) => void;
}

function ColorRows({ rows, current, pick }: RowsProps) {
  return rows.map(({ name, value, part, pointsAt, elsewhere }) => (
    <button
      type="button"
      key={name}
      role="menuitemradio"
      aria-checked={name === current}
      title={choiceTitle({ name, value, part, pointsAt, elsewhere })}
      onClick={() => pick(name)}
    >
      <span className="token-swatch" style={{ background: value }} />
      <ChoiceName name={name} part={part} pointsAt={pointsAt} elsewhere={elsewhere} />
      <span className="token-tick">{name === current ? '✓' : ''}</span>
    </button>
  ));
}

/** The colours named for the field under one heading, every other under a second, then the raw and another page's. */
function ColorGroups({ groups, current, pick }: { groups: Scoped } & Omit<RowsProps, 'rows'>) {
  const id = useId();
  return colorSections(groups).map(({ title, rows }, i) => (
    <div role="group" key={title} aria-labelledby={`${id}${i}`}>
      <p className="token-group" id={`${id}${i}`}>
        {title}
      </p>
      <ColorRows rows={rows} current={current} pick={pick} />
    </div>
  ));
}

/** The list, or the form for a new token that takes its place. */
function useTokenPopup() {
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const [form, setForm] = useState<MenuSpot | null>(null);
  const close = () => {
    setSpot(null);
    setForm(null);
  };
  const open = spot !== null || form !== null;
  // Esc goes first to a colour being typed in the form, which it discards.
  const ref = useOutsideClose(open, close, undefined, () => holdsColorDraft(ref.current, document.activeElement));
  // The panel scrolled under it: focus that was in the form rests on the field's button, not on the body.
  useClosedByMoving(open, ref, () => {
    const within = form && ref.current?.contains(document.activeElement);
    close();
    if (within) ref.current?.querySelector('button')?.focus({ preventScroll: true });
  });
  return { spot, setSpot, form, setForm, close, ref };
}

/** The last row of a field's list: a line, and the way to make a token of the field's colour. */
function NewRow({ lined, onClick }: { lined: boolean; onClick: () => void }) {
  return (
    <>
      {lined && <hr />}
      <button type="button" role="menuitem" className="token-new-from" onClick={onClick}>
        New token from this colour…
      </button>
    </>
  );
}

/** The form's size, as its stylesheet gives it: its width, and about what it comes to with a reason showing. */
const FORM_WIDTH = 260;
const FORM_HEIGHT = 360;

function formSpot(button: Element | null | undefined, prefer: MenuSide | undefined): MenuSpot | null {
  const view = { width: innerWidth, height: innerHeight };
  return button ? menuSpot(button.getBoundingClientRect(), FORM_HEIGHT, view, FORM_WIDTH, prefer) : null;
}

/** How many rows the headings of a list in groups take; none for a list in one. */
export function headingsOf(groups: Scoped | null): number {
  if (!groups) return 0;
  return [groups.fits, groups.raw, groups.others].filter((list) => list.length > 0).length;
}

/** A colour's value, which opens the list of the page's colour tokens and gives the field the one that is chosen. */
export function TokenMenu({ label, shown, options, current, sets, color, onPick }: Props) {
  const prefer = useContext(PreferredSide);
  const tokens = useContext(NewTokenContext);
  const { spot, setSpot, form, setForm, close, ref } = useTokenPopup();
  const open = spot !== null;
  const onKeyDown = useMenuNav(ref, open);
  const canMake = !!tokens && !!color && shown !== 'None' && shown !== 'Mixed';
  if (!options.length && !canMake) return <span className="color-value">{shown}</span>;
  const groups = scoped(options, sets);
  // A row for each heading, where the list is in groups, and one for a new token.
  const rows = rowsTall(options) + (groups ? colorSections(groups).length : 0) + (canMake ? 1 : 0);
  const pick = (name: string) => {
    close();
    if (name !== current) onPick(name);
  };
  const button = () => ref.current?.querySelector('button');
  const startNew = () => {
    setForm(formSpot(button(), prefer));
    setSpot(null);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div
      className="token-menu"
      ref={ref}
      // The form has its own keys, and its own clicks.
      onKeyDown={form ? undefined : onKeyDown}
      // Inside a field's label, whose click would otherwise open the colour well.
      onClick={form ? undefined : (e) => e.preventDefault()}
    >
      <button
        type="button"
        className="token-pick"
        aria-haspopup="menu"
        aria-expanded={open || !!form}
        aria-label={`${label} token, ${shown}`}
        title={`Use a colour token for ${label.toLowerCase()}`}
        onClick={(e) => (open || form ? close() : setSpot(spotFor(e.currentTarget, rows, prefer)))}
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
          {canMake && <NewRow lined={options.length > 0} onClick={startNew} />}
        </div>
      )}
      {form && tokens && (
        <NewTokenForm
          color={color}
          tokens={tokens}
          spot={form}
          // This render's: the form keeps the one Add was pressed with, whatever is picked while it waits.
          onAdded={(name) => onPick(name)}
          onClose={() => {
            button()?.focus({ preventScroll: true });
            close();
          }}
        />
      )}
    </div>
  );
}
