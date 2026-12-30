import { useCallback, useEffect, useRef, useState } from 'react';
import type { AskRequest } from '../shared/claude.ts';
import type { ComponentNames, MadeBy } from '../shared/components.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { askTarget } from './askTarget.ts';
import { type FrameModel, newId } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { alikeOf, labelFor } from './componentLabel.ts';
import { askMadeBy, askNames } from './componentsAsk.ts';
import {
  adviceFor,
  canMake,
  chosenRows,
  type MakeForm,
  nameProblem,
  placesOf,
  requestOf,
  uncertainName,
  variesRows,
} from './makeForm.ts';
import { askMatches } from './matchReads.ts';
import type { ElementSelection } from './selection.ts';
import { similarCounts } from './similarCounts.ts';
import { waitingText } from './similarText.ts';
import { useInstead, useNames } from './useKnownComponents.ts';
import { isPlain, moreText, planOf, useMatchReads, useMatchRows } from './useMatchRows.ts';
import type { MovedCheckApi } from './useMovedCheck.ts';
import type { OwnerAnswer } from './useOwner.ts';
import type { SimilarApi } from './useSimilar.ts';

interface Asks {
  matches: typeof askMatches;
  names: () => Promise<ComponentNames | null>;
  madeBy: (el: Parameters<typeof askMadeBy>[0]) => Promise<MadeBy | null>;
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

/**
 * Making a component of the selected element and those like it (SPEC.md, "Make a component"). While its form is open
 * Show similar is on, so what is in its list is what is outlined; it's left as it was, however the form goes.
 */
export function useMakeComponent(options: MakeOptions): MakeApi {
  const { selected, owner, similar, frames, ask, say, showControls, unavailable } = options;
  const asks = options.asks ?? ASKS;
  const [making, setMaking] = useState<Making | null>(null);
  const [name, setName] = useState('');
  const [ticked, setTicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [sending, setSending] = useState(false);
  const why = whyNotMade(options);
  const offered = why === null && !owner?.waiting;

  const on = making !== null && similar.on;
  const read = useMatchReads(on, options, asks.matches);
  const rows = useMatchRows(read, similar);
  const known = useNames(on, asks.names);
  const instead = useInstead(rows, asks.madeBy);

  const open = () => {
    if (making || !offered) return;
    const wasOn = similar.on;
    if (!wasOn) similar.toggle();
    setMaking({ wasOn, restore: similarCounts.remember() });
    setName('');
    setTicked(new Map());
  };
  const close = useCallback(() => {
    making?.restore(frames);
    setMaking(null);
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

  const send = async (request: AskRequest) => {
    setSending(true);
    const reached = await ask(request);
    setSending(false);
    if (reached) cancel();
    return reached;
  };
  const chosen = chosenRows(rows);
  const varies = variesRows(
    chosen.map((r) => r.read),
    ticked,
  );
  const make = async () => {
    const request = { ...requestOf(name, varies, rows), key: newId('make') };
    setSending(true);
    const look = await options.moved.look(request, planOf(read.reads, chosen));
    const isAsked = await send({ prompt: `Make a component called ${name}.`, mode: 'change', make: request });
    if (isAsked) options.moved.keep(look);
  };
  const form: MakeForm | null = on
    ? {
        name,
        setName,
        problem: nameProblem(name, known),
        uncertain: uncertainName(name, known),
        varies,
        setVaries: (key, isOn) => setTicked((had) => new Map(had).set(key, isOn)),
        rows,
        setRow: ({ page, selector }, isIn) => (isIn ? similar.putBack : similar.takeOut)({ page, selector }),
        more: moreText(read.reads, rows.filter((r) => r.isIn).length),
        waiting: waitingText(similar),
        advice: chosen.length ? adviceFor(placesOf(chosen.map((r) => r.read))) : null,
        instead: instead?.name ?? null,
        takeInstead: () => {
          const target = askTarget(selected, { frames: [...frames] });
          if (instead && target) void send({ prompt: insteadPrompt(instead), mode: 'change', target });
        },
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
