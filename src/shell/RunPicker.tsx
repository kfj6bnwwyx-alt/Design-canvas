import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { DEFAULT } from '../shared/runChoice.ts';
import { AskIcon, ChevronIcon, CodexIcon, DevinIcon } from './icons.tsx';
import { type MenuSpot, menuSpot } from './menuSpot.ts';
import { chooseBoth, chooseRun, useRunChoice } from './runChoiceStore.ts';
import { EFFORT_ROWS, MODEL_ROWS, menuKey, nameOf, pickerLabel, pickerName, type Zone } from './runMenu.ts';
import { useClosedByMoving } from './TokenMenu.tsx';
import { useOutsideClose } from './useOutsideClose.ts';
import './RunPicker.css';

interface Agent {
  id: string;
  name: string;
}

interface Props {
  /** The agent that's asked: only Claude has a model and an effort to choose. */
  agent: Agent;
  /** Who else can be chosen. With fewer than two there's no rail, as in the box on the board. */
  agents?: Agent[];
  /** Something is running, so the agent can't change. */
  working?: boolean;
  onChoose?: (id: string) => void;
}

const MARKS: Record<string, () => ReactNode> = { claude: AskIcon, codex: CodexIcon, devin: DevinIcon };

const CHOICE_TITLE = 'For everything you ask Claude from the board, in this project and browser';
const EFFORT_TITLE = 'How much Claude thinks before it acts: more takes longer and more tokens';
const BUSY = "the agent can't change while something is running";

/** A row, the list's padding, and the menu's widths: what placing it needs to know (RunPicker.css). */
const ROW = 26;
const AROUND = 10;
const WIDE = 240;
const NARROW = 200;
/** The efforts with their header, which is the most the list shows: it opens the same way whichever it shows. */
const TALLEST = (EFFORT_ROWS.length + 1) * ROW + AROUND;

const widthFor = (rail: boolean) => (rail ? WIDE : NARROW);

function spotFor(button: HTMLElement, rail: boolean): MenuSpot {
  const view = { width: innerWidth, height: innerHeight };
  return menuSpot(button.getBoundingClientRect(), TALLEST, view, widthFor(rail));
}

const sameSpot = (a: MenuSpot, b: MenuSpot) =>
  a.left === b.left && a.top === b.top && a.bottom === b.bottom && a.maxHeight === b.maxHeight;

/** Where the focus is to go once the menu has drawn: the chosen row, or the row whose efforts were just left. */
type Want = { zone: 'chosen' } | { zone: 'row'; model: string };

const items = (menu: HTMLElement, zone: Zone) => [
  ...menu.querySelectorAll<HTMLButtonElement>(`[data-zone="${zone}"]:not(:disabled)`),
];

const zoneOf = (el: Element | null): Zone | null =>
  (el?.closest<HTMLElement>('[data-zone]')?.dataset.zone as Zone | undefined) ?? null;

function focusWanted(menu: HTMLElement, want: Want) {
  const list = [...items(menu, 'rows'), ...items(menu, 'efforts')];
  const found =
    want.zone === 'row'
      ? list.find((el) => el.dataset.model === want.model)
      : list.find((el) => el.getAttribute('aria-checked') === 'true');
  // With another agent there's no row to choose: the rail's mark, or the menu itself so that Esc and Tab are its.
  const rail = items(menu, 'rail').find((el) => el.getAttribute('aria-checked') === 'true');
  (found ?? list[0] ?? rail ?? menu).focus({ preventScroll: true });
}

/** The agents down the left, each a mark with its name. */
function Rail({ agents, agent, working, onChoose }: Required<Props>) {
  return (
    <fieldset className="run-rail" aria-label="Agent">
      {agents.map((a) => {
        const Mark = MARKS[a.id];
        return (
          <button
            type="button"
            key={a.id}
            data-zone="rail"
            role="menuitemradio"
            aria-checked={a.id === agent.id}
            aria-label={a.name}
            title={working ? `${a.name}: ${BUSY}` : a.name}
            disabled={working}
            onClick={() => a.id !== agent.id && onChoose(a.id)}
          >
            {Mark ? <Mark /> : a.name.charAt(0)}
          </button>
        );
      })}
    </fieldset>
  );
}

interface RowsProps {
  model: string;
  effort: string;
  onModel: (model: string) => void;
  onEfforts: (model: string) => void;
}

/** A row for each model: the model itself, and the effort with a way to the others. */
function ModelRows({ model, effort, onModel, onEfforts }: RowsProps) {
  const effortName = nameOf(EFFORT_ROWS, effort);
  return MODEL_ROWS.map((row) => (
    <div className="run-row" key={row.value}>
      <button
        type="button"
        className="run-model"
        data-zone="rows"
        data-model={row.value}
        role="menuitemradio"
        aria-checked={row.value === model}
        onClick={() => onModel(row.value)}
      >
        <span className="run-tick" aria-hidden="true">
          {row.value === model ? '✓' : ''}
        </span>
        {row.name}
      </button>
      {/* By the keyboard it's → from the row, so it isn't a stop of its own. */}
      <button
        type="button"
        className="run-effort"
        tabIndex={-1}
        role="menuitem"
        aria-haspopup="menu"
        aria-label={`Effort for ${row.name}: ${effortName}`}
        title={EFFORT_TITLE}
        onClick={() => onEfforts(row.value)}
      >
        {effortName}
        <ChevronIcon />
      </button>
    </div>
  ));
}

/** The efforts, in place of the rows, for the model whose arrow was taken. */
function Efforts(p: { model: string; effort: string; onBack: () => void; onEffort: (effort: string) => void }) {
  const model = nameOf(MODEL_ROWS, p.model);
  return (
    <fieldset className="run-efforts" aria-label={`Effort for ${model}`}>
      <button type="button" className="run-back" data-zone="efforts" role="menuitem" onClick={p.onBack}>
        <span className="run-tick" aria-hidden="true">
          ‹
        </span>
        <span className="sr-only">Back from </span>
        {model}
      </button>
      {EFFORT_ROWS.map((row) => (
        <button
          type="button"
          key={row.value}
          data-zone="efforts"
          role="menuitemradio"
          aria-checked={row.value === p.effort}
          onClick={() => p.onEffort(row.value)}
        >
          <span className="run-tick" aria-hidden="true">
            {row.value === p.effort ? '✓' : ''}
          </span>
          {row.name}
        </button>
      ))}
    </fieldset>
  );
}

/** Whether the focus fell to nothing. Somewhere the person put it is theirs. */
function focusLost(menu: HTMLElement): boolean {
  const active = document.activeElement;
  return !active || active === document.body || (menu.contains(active) && active.matches(':disabled'));
}

/**
 * A wheel over the menu is the menu's: in the box on the board it would otherwise reach the stage and pan. The browser
 * still scrolls a clipped menu; a pinch or ⌘ + wheel would zoom the whole page, so that does nothing.
 */
function useOwnWheel(menu: RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    const el = menu.current;
    if (!open || !el) return;
    const onWheel = (e: WheelEvent) => {
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [menu, open]);
}

/** The menu's state: where it is, which model's efforts it shows, and where the focus goes next. */
function useRunMenu(rail: boolean, claude: boolean) {
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const [asked, setEffortsFor] = useState<string | null>(null);
  const effortsFor = claude ? asked : null;
  const want = useRef<Want | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = spot !== null;

  const close = () => {
    setSpot(null);
    setEffortsFor(null);
  };
  /** Closed by choosing or by a key: the keyboard carries on from the button. */
  const done = () => {
    button.current?.focus({ preventScroll: true });
    close();
  };
  const show = () => {
    if (!button.current) return;
    want.current = { zone: 'chosen' };
    setSpot(spotFor(button.current, rail));
  };
  const openEfforts = (model: string) => {
    want.current = { zone: 'chosen' };
    setEffortsFor(model);
  };
  /** Another agent's rows aren't the ones whose efforts were showing. */
  const forgetEfforts = () => setEffortsFor(null);
  const back = () => {
    if (!effortsFor) return false;
    want.current = { zone: 'row', model: effortsFor };
    setEffortsFor(null);
    return true;
  };
  const wrapper = useOutsideClose(open, close, back);
  useClosedByMoving(open, wrapper, close);
  // The button moves with what's round it (the box on the board as the board pans, a line added above it).
  useLayoutEffect(() => {
    if (!spot || !button.current) return;
    const next = spotFor(button.current, rail);
    if (!sameSpot(spot, next)) setSpot(next);
  });
  useLayoutEffect(() => {
    if (!menu.current) return;
    if (want.current) focusWanted(menu.current, want.current);
    // What had the focus went: its button was disabled as a run started, or unmounted as the agent changed. With the
    // focus on nothing the board's keys (⌫) would act behind the menu.
    else if (focusLost(menu.current)) focusWanted(menu.current, { zone: 'chosen' });
    want.current = null;
  });
  useOwnWheel(menu, open);
  return { spot, effortsFor, wrapper, button, menu, show, close, done, openEfforts, forgetEfforts, back };
}

type Menu = ReturnType<typeof useRunMenu>;

/** Whether Tab has somewhere to go: from the rail to any rows, from the rows to a rail a run hasn't disabled. */
const hasAcross = (menu: HTMLElement, from: Zone) =>
  from === 'rail' ? items(menu, 'rows').length + items(menu, 'efforts').length > 0 : items(menu, 'rail').length > 0;

/** The keys in the open menu. True when the key was used. */
function actOn(key: string, m: Menu): boolean {
  const menu = m.menu.current;
  if (!menu) return false;
  const active = document.activeElement as HTMLButtonElement;
  const zone = zoneOf(active) ?? (m.effortsFor ? 'efforts' : 'rows');
  const list = items(menu, zone);
  const act = menuKey(key, { zone, index: list.indexOf(active), count: list.length, across: hasAcross(menu, zone) });
  if (act === null) return false;
  if (act === 'leave') {
    // Not used up: Tab goes on from the button.
    m.done();
    return false;
  }
  if (act === 'efforts') m.openEfforts(active.dataset.model ?? DEFAULT);
  else if (act === 'back') m.back();
  else if (act === 'across') across(menu, zone);
  else list[act.to]?.focus();
  return true;
}

/** Tab, between the rail and the list. */
function across(menu: HTMLElement, from: Zone) {
  if (from === 'rail') focusWanted(menu, { zone: 'chosen' });
  else
    items(menu, 'rail')
      .find((el) => el.getAttribute('aria-checked') === 'true')
      ?.focus();
}

const OPENS = new Set(['Enter', ' ', 'ArrowDown']);

/**
 * One button for what the next runs go with, wherever Claude is asked from: it opens the agents down the left and a row
 * per model with its effort. "Default" is whatever Claude Code goes by itself.
 */
export function RunPicker({ agent, agents = [], working = false, onChoose = () => {} }: Props) {
  const choice = useRunChoice();
  const claude = agent.id === 'claude';
  const rail = agents.length > 1;
  const m = useRunMenu(rail, claude);
  const open = m.spot !== null;

  // Nothing typed here is the board's: not an arrow, not Space (which pans), not a tool's letter.
  const onKeyDown = (e: KeyboardEvent) => {
    const onButton = e.target === m.button.current;
    if (!open && !(onButton && OPENS.has(e.key))) return;
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    if (!open) {
      e.preventDefault();
      m.show();
    } else if (onButton && e.key === 'ArrowDown' && m.menu.current) {
      e.preventDefault();
      focusWanted(m.menu.current, { zone: 'chosen' });
    } else if (!onButton && actOn(e.key, m)) e.preventDefault();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the buttons inside, which have the focus
    <div className="run-picker" ref={m.wrapper} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={m.button}
        className="run-picker-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={pickerName(agent, choice)}
        title={claude ? CHOICE_TITLE : 'Which agent works on this'}
        onClick={() => (open ? m.close() : m.show())}
      >
        <span className="run-picker-label">{pickerLabel(agent, choice)}</span>
        <ChevronIcon />
      </button>
      {m.spot && (
        <div
          ref={m.menu}
          className="menu run-menu"
          role="menu"
          tabIndex={-1}
          aria-label={claude ? 'Model and effort' : 'Agent'}
          style={{ ...m.spot, width: widthFor(rail) }}
        >
          {rail && (
            <Rail
              agent={agent}
              agents={agents}
              working={working}
              onChoose={(id) => {
                m.forgetEfforts();
                onChoose(id);
              }}
            />
          )}
          <div className="run-list">
            {!claude && <p className="run-note">{agent.name} uses the model set in its own settings, not here.</p>}
            {claude && m.effortsFor !== null && (
              <Efforts
                model={m.effortsFor}
                effort={choice.effort}
                onBack={m.back}
                onEffort={(effort) => {
                  chooseBoth(m.effortsFor ?? DEFAULT, effort);
                  m.done();
                }}
              />
            )}
            {claude && m.effortsFor === null && (
              <ModelRows
                {...choice}
                onEfforts={m.openEfforts}
                onModel={(model) => {
                  chooseRun('model', model);
                  m.done();
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
