import { type KeyboardEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type MenuCommand,
  type MenuEntry,
  menuKey,
  placeMenu,
  placeSubmenu,
  pointedRow,
  startRow,
} from './contextMenu.ts';
import { outsideAll, screenMenus, travel } from './screenMenus.ts';
import { useLatest } from './useLatest.ts';
import type { ViewStore } from './viewStore.ts';

interface Props {
  /** Where it was opened, in window px. */
  at: { x: number; y: number };
  /** What it's for, for assistive technology. */
  label: string;
  entries: MenuEntry[];
  /** The camera: the menu closes when the board moves under it. */
  store: ViewStore;
  /** A screen asked for it: its rows take no click for a moment (screenMenus.ts). */
  fromScreen: boolean;
  /** Opened from the keyboard: it starts on its first row. One a pointer opened starts on none. */
  byKey: boolean;
  onClose: () => void;
  /** The person took up a menu a screen opened (useContextMenu's `takeUpMenu`). */
  onTakeUp?: () => void;
}

type Place = { left: number; top: number };

const roomOf = () => ({ width: window.innerWidth, height: window.innerHeight });

/** Anything that moves the board, or takes the person elsewhere, closes the menu. */
function useCloseOn(store: ViewStore, close: () => void, inside: RefObject<HTMLDivElement | null>) {
  const latest = useLatest(close);
  useEffect(() => {
    const shut = () => latest.current();
    const onDown = (e: PointerEvent) => {
      if (!inside.current?.contains(e.target as Node)) shut();
    };
    const stopWatching = store.subscribe(shut);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('wheel', shut, true);
    window.addEventListener('resize', shut);
    // A press in a screen's page goes to the page, and only takes focus from this window.
    window.addEventListener('blur', shut);
    return () => {
      stopWatching();
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('wheel', shut, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('blur', shut);
    };
  }, [store, latest, inside]);
}

/** Focus goes back where it was when the menu closes, unless what was chosen took it somewhere (a note to write in). */
function useFocusReturn() {
  useLayoutEffect(() => {
    const before = document.activeElement;
    return () => {
      const now = document.activeElement;
      const lost = !now || now === document.body || now.closest('.context-menu');
      if (lost && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
}

/**
 * Whether the shell has seen the pointer outside the menu since it opened (screenMenus.ts). It sees only the pointer
 * over its own document, never inside a page, so where that's unknown the pointer counts as inside.
 */
function useBeenOutside(watch: boolean, menu: RefObject<HTMLDivElement | null>) {
  const outside = useRef(false);
  useEffect(() => {
    if (!watch) return;
    const onPointer = (e: PointerEvent) => {
      const lists = [...(menu.current?.querySelectorAll<HTMLElement>('.menu') ?? [])];
      // Not yet placed: there's no box to be outside of.
      if (!e.isTrusted || !lists.length || lists.some((l) => l.style.visibility === 'hidden')) return;
      const boxes = lists.map((l) => l.getBoundingClientRect());
      if (outsideAll({ x: e.clientX, y: e.clientY }, boxes)) outside.current = true;
    };
    const kinds = ['pointermove', 'pointerover', 'pointerout'] as const;
    for (const kind of kinds) window.addEventListener(kind, onPointer, true);
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, onPointer, true);
    };
  }, [watch, menu]);
  return outside;
}

/**
 * Whether the person has taken up the menu, so it takes focus and keys. One the shell opened, they have. One a screen
 * opened (which its page could have asked for at will, where it likes) is theirs once they click it after a moment;
 * the pointer over it never makes it so, and picks a row only once it has come in from outside (screenMenus.ts).
 */
function useEngagement(
  fromScreen: boolean,
  openedAt: number,
  menu: RefObject<HTMLDivElement | null>,
  onTakeUp: () => void,
) {
  const theirs = useRef(!fromScreen);
  const [engaged, setEngaged] = useState(!fromScreen);
  const beenOutside = useBeenOutside(fromScreen, menu);
  const takeUp = (isTrusted: boolean) => {
    if (!theirs.current && screenMenus.takesUp(openedAt, isTrusted)) {
      theirs.current = true;
      // Now, before the click goes on to its row: what the row does may act on what's selected (Copy name).
      flushSync(() => {
        setEngaged(true);
        onTakeUp();
      });
    }
    return theirs.current;
  };
  // A click anywhere on it takes it up: a row (which also chooses it), or between them. Not one on a dangerous row,
  // which the page may have put under the pointer: that neither counts nor takes it up (screenMenus.ts). And how far
  // the person's pointer has travelled over it.
  const latest = useLatest(takeUp);
  const travelled = useRef(travel());
  useEffect(() => {
    const el = menu.current;
    if (!fromScreen || !el) return;
    const onClick = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.('.is-danger')) latest.current(e.isTrusted);
    };
    const onMove = (e: PointerEvent) => {
      if (e.isTrusted) travelled.current.move(e.clientX, e.clientY);
    };
    // Until it's theirs, a press on it leaves focus where it was: in the page's field they may be typing in.
    const onDown = (e: MouseEvent) => {
      if (!theirs.current) e.preventDefault();
    };
    el.addEventListener('click', onClick, true);
    el.addEventListener('pointermove', onMove, true);
    el.addEventListener('mousedown', onDown, true);
    return () => {
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('pointermove', onMove, true);
      el.removeEventListener('mousedown', onDown, true);
    };
  }, [fromScreen, menu, latest]);
  const points = (isTrusted: boolean) =>
    theirs.current || screenMenus.pointsAt(openedAt, isTrusted, beenOutside.current);
  /** Whether a click on a row counts: on a dangerous one, only once the person has shown the menu is theirs. */
  const takesClick = (isTrusted: boolean, danger: boolean) => {
    if (!fromScreen) return true;
    if (!danger) return takeUp(isTrusted);
    return screenMenus.takesDanger(openedAt, isTrusted, {
      beenOutside: beenOutside.current,
      clickedSafe: theirs.current,
      travelled: travelled.current.far(),
    });
  };
  return { engaged, takesClick, points };
}

/** Esc closes a menu nobody has taken up yet, which has no focus to hear it; every other key goes where it was going. */
function useEscapeWhileIdle(idle: boolean, close: () => void) {
  const latest = useLatest(close);
  useEffect(() => {
    if (!idle) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [idle, latest]);
}

/**
 * The board's right-click menu: keys move through it, Enter or a click chooses, Esc or a press outside closes it. One
 * the shell opened has focus, but if a pointer opened it, no current row until an arrow key or the pointer picks one.
 */
export function ContextMenu({ at, label, entries, store, fromScreen, byKey, onClose, onTakeUp }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [openedAt] = useState(Date.now);
  const { engaged, takesClick, points } = useEngagement(fromScreen, openedAt, ref, onTakeUp ?? (() => {}));
  useCloseOn(store, onClose, ref);
  useFocusReturn();
  useEscapeWhileIdle(!engaged, onClose);
  return (
    <div className="context-menu" ref={ref}>
      <MenuList
        entries={entries}
        label={label}
        place={(size) => placeMenu(at, size, roomOf())}
        focusFirst={byKey}
        engaged={engaged}
        points={points}
        takesClick={takesClick}
        onChoose={(entry) => {
          onClose();
          entry.run();
        }}
        onClose={onClose}
      />
    </div>
  );
}

type Item = Extract<MenuEntry, { kind: 'item' }>;

interface ListProps {
  entries: MenuEntry[];
  label: string;
  /** Where it goes, given its size. */
  place: (size: { width: number; height: number }) => Place;
  /** Opened from the keyboard: its first entry is current and takes focus. */
  focusFirst: boolean;
  /** Set on a submenu: closes just it. */
  onBack?: () => void;
  /** Taken up by the person: until then it takes no focus and no keys. */
  engaged: boolean;
  /** Whether a pointer move (real or not) makes the row under it current, without taking keys. */
  points: (isTrusted: boolean) => boolean;
  /** Whether a click (real or not) on a row counts. */
  takesClick: (isTrusted: boolean, danger: boolean) => boolean;
  onChoose: (entry: Item) => void;
  onClose: () => void;
}

/** One level of the menu; a submenu is drawn beside it as its own list. */
function MenuList(props: ListProps) {
  const { entries, label, place, focusFirst, onBack, engaged, points, takesClick, onChoose, onClose } = props;
  const [active, setActive] = useState(() => startRow(entries, focusFirst));
  const [sub, setSub] = useState<{ at: number; focus: boolean } | null>(null);
  const [refused, setRefused] = useRefusal();
  const [spot, setSpot] = useState<Place | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: placed once, where it opened
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    if (r) setSpot(place({ width: r.width, height: r.height }));
  }, []);
  // Once it's placed: until then it's hidden, and can't take focus. With no current row the menu itself has it, so its
  // keys work; a submenu the pointer opened leaves focus where it is.
  useEffect(() => {
    if (!spot || !engaged || sub?.focus) return;
    if (active >= 0) rows.current[active]?.focus({ preventScroll: true });
    else if (!onBack) box.current?.focus({ preventScroll: true });
  }, [active, sub, spot, onBack, engaged]);

  const run = (cmd: MenuCommand) => {
    if (cmd.kind === 'move') return setActive(cmd.to);
    if (cmd.kind === 'open-sub') return setSub({ at: active, focus: true });
    if (cmd.kind === 'close') return cmd.all ? onClose() : onBack?.();
    const entry = entries[active];
    if (entry?.kind === 'item') onChoose(entry);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Not theirs yet: no key on it does anything, here or on the board (Esc is heard on the window).
    if (!engaged) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    // The board's shortcuts wait until the menu's gone.
    e.stopPropagation();
    const cmd = menuKey(e.key, entries, active, !!onBack);
    if (!cmd) return;
    e.preventDefault();
    run(cmd);
  };
  const opened = sub !== null ? entries[sub.at] : null;

  return (
    <>
      <p className="sr-only" role="status">
        {refused !== null ? REFUSED_HINT : ''}
      </p>
      <div
        ref={box}
        className="menu"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        style={spot ?? { visibility: 'hidden' }}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        {entries.map((entry, i) => (
          <MenuRow
            // biome-ignore lint/suspicious/noArrayIndexKey: a menu's entries are fixed while it's open
            key={i}
            entry={entry}
            open={sub?.at === i}
            ref={(el) => {
              rows.current[i] = el;
            }}
            onPoint={(isTrusted) => {
              // A menu that just appeared under a pointer that never moved hasn't been pointed at by anyone.
              if (pointedRow(active, i, points(isTrusted)) !== i || sub?.at === i) return;
              setActive(i);
              setSub(entry.kind === 'submenu' && !entry.disabled ? { at: i, focus: false } : null);
            }}
            refused={refused === i}
            onPress={(isTrusted) => {
              const danger = entry.kind === 'item' && !!entry.danger;
              if (!takesClick(isTrusted, danger)) {
                if (danger && isTrusted) setRefused(i);
                return;
              }
              if (entry.kind === 'item') onChoose(entry);
              else setSub({ at: i, focus: true });
            }}
          />
        ))}
      </div>
      {opened?.kind === 'submenu' && sub && (
        <MenuList
          key={sub.at}
          entries={opened.entries}
          label={opened.label}
          place={(size) => {
            const row = rows.current[sub.at]?.getBoundingClientRect();
            return row ? placeSubmenu(row, size, roomOf()) : { left: 0, top: 0 };
          }}
          focusFirst={sub.focus}
          onBack={() => setSub(null)}
          engaged={engaged}
          points={points}
          takesClick={takesClick}
          onChoose={onChoose}
          onClose={onClose}
        />
      )}
    </>
  );
}

interface RowProps {
  entry: MenuEntry;
  /** Its submenu is showing. */
  open: boolean;
  ref: (el: HTMLButtonElement | null) => void;
  /** A click on it didn't count: it says what would. */
  refused?: boolean;
  /** The pointer moved over it; whether the move was a real one. */
  onPoint: (isTrusted: boolean) => void;
  onPress: (isTrusted: boolean) => void;
}

/** A plain item, or a setting that's ticked or not. */
const roleOf = (entry: Item) =>
  entry.checked === undefined
    ? { role: 'menuitem' }
    : { role: entry.radio ? 'menuitemradio' : 'menuitemcheckbox', 'aria-checked': entry.checked };

/** What a dangerous row says when a click on it didn't count (screenMenus.ts): what to do, changing nothing itself. */
const REFUSED_HINT = 'Move the pointer, then click';

/** The row whose click just didn't count, for a moment. */
function useRefusal() {
  const [row, setRow] = useState<number | null>(null);
  useEffect(() => {
    if (row === null) return;
    const done = setTimeout(() => setRow(null), 2500);
    return () => clearTimeout(done);
  }, [row]);
  return [row, setRow] as const;
}

function MenuRow({ entry, open, refused, ref, onPoint, onPress }: RowProps) {
  if (entry.kind === 'separator') return <hr className="menu-separator" />;
  // The menu's own name says it to assistive technology; this shows what the rows below act on.
  if (entry.kind === 'heading')
    return (
      <div className="menu-heading" aria-hidden="true" title={entry.label}>
        {entry.label}
      </div>
    );
  const common = {
    ref,
    type: 'button' as const,
    tabIndex: -1,
    disabled: entry.disabled,
    title: entry.hint,
    onPointerMove: (e: { isTrusted: boolean }) => onPoint(e.isTrusted),
    onClick: (e: { isTrusted: boolean }) => onPress(e.isTrusted),
  };
  if (entry.kind === 'submenu') {
    return (
      <button {...common} role="menuitem" aria-haspopup="menu" aria-expanded={open}>
        <span className="menu-check" aria-hidden="true" />
        <span className="menu-label">{entry.label}</span>
        <span className="menu-more" aria-hidden="true">
          ▸
        </span>
      </button>
    );
  }
  return (
    <button
      {...common}
      {...roleOf(entry)}
      aria-label={entry.about && `${entry.label}: ${entry.about}`}
      className={entry.danger ? 'is-danger' : undefined}
    >
      <span className="menu-check" aria-hidden="true">
        {entry.checked ? '✓' : ''}
      </span>
      <span className="menu-label">{entry.label}</span>
      {entry.keys && (
        // Its name is the label alone: the key is shown, not read out.
        <span aria-hidden="true">
          <kbd>{entry.keys}</kbd>
        </span>
      )}
      {refused && (
        // Its name stays the label: the hint is said by the live region the menu keeps.
        <span className="menu-refused" aria-hidden="true">
          {REFUSED_HINT}
        </span>
      )}
    </button>
  );
}
