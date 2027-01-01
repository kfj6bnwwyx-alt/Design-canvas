import { useCallback, useEffect, useRef, useState } from 'react';
import { type FrameModel, newId } from '../model/board.ts';
import type { AskRequest } from '../shared/claude.ts';
import type { ComponentNames, MadeBy } from '../shared/components.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { askTarget } from './askTarget.ts';
import type { Inspectors } from './bridge.ts';
import { alikeOf, labelFor } from './componentLabel.ts';
import { askMadeBy, askNames } from './componentsAsk.ts';
import {
  adviceFor,
  canMake,
  chosenRows,
  type MakeForm,
  type MatchRow,
  nameProblem,
  requestOf,
  unansweredText,
  uncertainName,
} from './makeForm.ts';
import { askMatches } from './matchReads.ts';
import { type Choices, variesRows, withChoice } from './propChoices.ts';
import type { ElementSelection } from './selection.ts';
import { similarCounts } from './similarCounts.ts';
import { type AskMade, useMade, useNames } from './useKnownComponents.ts';
import { useLeaveOut } from './useLeaveOut.ts';
import { isPlain, moreText, planOf, useMatchReads, useMatchRows } from './useMatchRows.ts';
import type { MovedCheckApi } from './useMovedCheck.ts';
import type { OwnerAnswer } from './useOwner.ts';
import type { SimilarApi } from './useSimilar.ts';
import { looksVary } from './whatVaries.ts';

interface Asks {
  matches: typeof askMatches;
  names: () => Promise<ComponentNames | null>;
  madeBy: AskMade;
}
const ASKS: Asks = { matches: askMatches, names: () => askNames(), madeBy: (el) => askMadeBy(el) };

export interface MakeOptions {
  selected: ElementSelection | null;
  owner: OwnerAnswer | null;
  similar: SimilarApi;
  frames: readonly FrameModel[];
  inspectors: Pick<Inspectors, 'send'>;
  /** Ask Claude: whether the request reached the server. */
  ask: (request: AskRequest) => Promise<boolean>;
  say: (message: string) => void;
  /** Show *Controls*, which the form is in. */
  showControls: () => void;
  /** Why Claude can't run here, if so. */
  unavailable: string | null;
  /** The canvas says where an element is written. */
  componentsOn: boolean;
  /** Measures the places before Claude is asked, and again after (useMovedCheck.ts). */
  moved: Pick<MovedCheckApi, 'look' | 'keep'>;
  asks?: Asks;
}

export interface MakeApi {
  /** Whether a component can be made of what is selected. */
  offered: boolean;
  open: () => void;
  /** Open it for the element just selected, once the canvas knows what it is, or say why it can't be. */
  openFor: (el: Pick<ElementSnapshot, 'id' | 'selector'>) => void;
  /** Whether a screen's right-click menu offers it: whether it can be made is known once the element is selected. */
  inMenuOf: (frameId: string) => boolean;
  /** Its button takes the focus back when it comes in the form's place, once. */
  back: { current: boolean };
  form: MakeForm | null;
}

/** Why no component can be made of the element, or null when one can. */
function whyNotMade({ selected, owner, similar, frames }: MakeOptions): string | null {
  const frame = frames.find((f) => f.id === selected?.frameId);
  if (!selected || !owner || !isPlain(frame) || !similar.available) return 'A component can’t be made of this.';
  if (selected.snapshot) return 'This is a last-seen snapshot. It can be made a component once the app is back.';
  const label = labelFor(owner.owner, alikeOf(selected.el.similar, similar.reach), owner.couldMark);
  if (owner.owner?.kind === 'component') return `This is a component already: ${owner.owner.name}.`;
  return canMake(label.kind)
    ? null
    : 'The canvas can’t tell where this is written, so it can’t make a component of it.';
}

interface Making {
  wasOn: boolean;
  restore: ReturnType<typeof similarCounts.remember>;
}

const IS_FILE = /^[\w./@()[\]+-]{1,300}$/;

function insteadPrompt({ id, name }: MadeBy): string {
  const file = id.slice(0, id.lastIndexOf('#'));
  const where = IS_FILE.test(file) ? ` (${file})` : '';
  return `The selected element looks like the project’s component ${name}${where}. Use that component there instead of writing it out again.`;
}

/** Why there is nothing to ask for yet, or at all. */
function missingText(hasOwn: boolean, isOwnAsked: boolean, isAsking: boolean): string | null {
  if (!hasOwn && !isOwnAsked) return 'Reading the page…';
  if (!hasOwn) return 'The selected element couldn’t be read from its page, so there is nothing to make it from.';
  return isAsking ? 'Checking whether any of them is a component already…' : null;
}

/**
 * Making a component of the selected element and those like it (SPEC.md, "Make a component"). While its form is open
 * Show similar is on, so what is in its list is what is outlined; it's left as it was, however the form goes.
 */
export function useMakeComponent(options: MakeOptions): MakeApi {
  const { selected, owner, similar, frames, ask, say, showControls, unavailable } = options;
  const asks = options.asks ?? ASKS;
  const [making, setMaking] = useState<Making | null>(null);
  const [name, setName] = useState('');
  const [choices, setChoices] = useState<Choices>(new Map());
  const [sending, setSending] = useState(false);
  const why = whyNotMade(options);
  const offered = why === null && !owner?.waiting;

  const on = making !== null && similar.on;
  const read = useMatchReads(on, options, asks.matches);
  const rows = useMatchRows(read, similar);
  const { names: known, changes } = useNames(on, asks.names);
  const { made, isAsking } = useMade(on, rows, chosenRows(rows), asks.madeBy, changes);
  useLeaveOut(on, rows, made, similar.takeOut);
  const instead = rows.map((r) => made.get(r.key)).find((by) => !!by) ?? null;
  // Which form this is: one that was closed, or whose element is no longer selected, asks nothing.
  const run = useRef(0);
  const isOn = useRef(on);
  isOn.current = on;

  const open = () => {
    if (making || !offered) return;
    const wasOn = similar.on;
    if (!wasOn) similar.toggle();
    setMaking({ wasOn, restore: similarCounts.remember() });
    setName('');
    setChoices(new Map());
  };
  const close = useCallback(() => {
    run.current++;
    making?.restore(frames);
    setMaking(null);
    setSending(false);
  }, [making, frames]);
  const back = useRef(false);
  const cancel = () => {
    back.current = true;
    close();
    if (making && !making.wasOn) similar.toggle();
  };
  // What it was made from is no longer selected: Show similar went off with it.
  const left = making !== null && !similar.on;
  useEffect(() => {
    if (left) close();
  }, [left, close]);

  // Asked from the menu, for an element whose owner isn't known yet.
  const [wanted, setWanted] = useState<Pick<ElementSnapshot, 'id' | 'selector'> | null>(null);
  const waiting = !owner || owner.waiting;
  const isIt = !!wanted && (selected?.el.id === wanted.id || selected?.el.selector === wanted.selector);
  // biome-ignore lint/correctness/useExhaustiveDependencies: acts once, when the element and its owner are there
  useEffect(() => {
    if (!wanted || !selected) return;
    if (isIt && waiting && owner) return;
    setWanted(null);
    if (!isIt) return;
    if (why === null) open();
    else say(why);
  }, [wanted, selected, isIt, waiting]);
  const openFor = (el: Pick<ElementSnapshot, 'id' | 'selector'>) => {
    showControls();
    setWanted(el);
  };

  const chosen = chosenRows(rows);
  const matches = chosen.map((r) => r.read);
  const varies = variesRows(matches, choices);
  const choose = (key: string, chosen: { on?: boolean; name?: string }) =>
    setChoices((had) => withChoice(had, varies, key, chosen));
  const looks = looksVary(matches);
  /** Ask once the places have been looked at, and only if the form is still the one it was asked from. */
  const send = async (places: Parameters<MovedCheckApi['look']>[0], among: MatchRow[], request: AskRequest) => {
    const mine = run.current;
    const isOpen = () => run.current === mine && isOn.current;
    setSending(true);
    const look = await options.moved.look(places, planOf(read.reads, among));
    if (!isOpen()) return;
    const reached = await ask(request);
    if (reached) options.moved.keep(look);
    if (!isOpen()) return;
    setSending(false);
    if (reached) cancel();
  };
  const own = chosen.find((r) => r.isOwn);
  const missing = missingText(!!own, read.isOwnAsked, isAsking);
  const make = async () => {
    if (missing || varies.some((v) => v.problem)) return;
    const request = { ...requestOf(name, varies, rows, looks), key: newId('make') };
    await send(request, chosen, { prompt: `Make a component called ${name}.`, mode: 'change', make: request });
  };
  const takeInstead = async () => {
    const target = askTarget(selected, { frames: [...frames] });
    if (!instead || !target || !own) return;
    const using = { key: newId('use'), name: instead.name };
    const replace = [{ page: own.page, selector: own.selector }];
    await send({ ...using, replace }, [own], { prompt: insteadPrompt(instead), mode: 'change', target, using });
  };
  const form: MakeForm | null = on
    ? {
        name,
        setName,
        problem: nameProblem(name, known),
        uncertain: uncertainName(name, known),
        varies,
        looks,
        setVaries: (key, isOn) => choose(key, { on: isOn }),
        setProp: (key, called) => choose(key, { name: called }),
        rows: rows.map((r) => ({ ...r, ...(made.get(r.key) && { made: made.get(r.key)?.name }) })),
        setRow: ({ page, selector }, isIn) => (isIn ? similar.putBack : similar.takeOut)({ page, selector }),
        more: moreText(read.reads, rows.filter((r) => r.isIn).length),
        unanswered: unansweredText(read.unanswered),
        missing,
        advice: adviceFor(matches),
        instead: (own && instead?.name) ?? null,
        takeInstead: () => void takeInstead(),
        sending,
        whyNot: unavailable,
        send: () => void make(),
        cancel,
      }
    : null;
  const inMenuOf = (frameId: string) =>
    options.componentsOn && !unavailable && isPlain(frames.find((f) => f.id === frameId));
  return { offered, open, openFor, inMenuOf, back, form };
}
