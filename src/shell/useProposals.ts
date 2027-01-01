import { addEnd, twinNotice } from '../model/addEnds.ts';
import type { FrameModel } from '../model/board.ts';
import type { OptionMark } from '../model/boardChanges.ts';
import type { Scope } from '../model/edits.ts';
import { DEFAULT_DEVICE } from '../model/viewport.ts';
import type { NamedThing } from '../shared/names.ts';
import type { ShellOutcome } from '../shared/outcome.ts';
import { isPath, samePage } from '../shared/paths.ts';
import {
  boardFullWhy,
  MAX_SCREENS,
  type Proposal,
  parseProposal,
  parseScreenRequest,
  type ScreenRequest,
} from '../shared/proposal.ts';
import type { ElementSnapshot, StyleProp } from '../shared/protocol.ts';
import { parseSuggestion, type Suggestion, THREAD_ELEMENT_GONE, THREAD_PAGE_NOT_SHOWN } from '../shared/suggestion.ts';
import type { Inspectors } from './bridge.ts';
import { firstAddresses } from './firstAddresses.ts';
import { lateMoves } from './lateMoves.ts';
import { redrawnAs } from './options.ts';
import { answerWith, existingScreen, optionSource, scopeOf, sourceFrame } from './proposals.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import { useClaimedEvent } from './useClaimedEvent.ts';
import { type Described, useDescribe } from './useDescribe.ts';
import type { EditsApi } from './useEdits.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  frames: FrameModel[];
  names: NamedThing[];
  active: FrameModel | undefined;
  inspectors: Inspectors;
  groupOf: (frameId: string) => string;
  addVariant: (source: FrameModel, name: string) => FrameModel | null;
  fork: (source: FrameModel, variant: FrameModel) => void;
  propose: (
    variant: FrameModel,
    sourceGroup: string,
    snap: ElementSnapshot,
    prop: Proposal['changes'][number]['prop'],
    value: string,
    scope: Scope | null,
  ) => void;
  /** Bring the new variant into view. */
  /** `alongside`: what it is to be seen with, such as the screen a variant or an option is of. */
  reveal: (frame: FrameModel, alongside?: FrameModel[]) => void;
  addScreen: (path: string, device: string, name?: string, option?: OptionMark, height?: number) => FrameModel | null;
  /** Give a screen already there a height of its own. */
  setHeight: (id: string, height: number) => void;
  /** Mark a screen shown again as an option for this one. */
  tagOption: (frame: FrameModel, option: OptionMark) => void;
  swapPage: (from: string, to: string) => boolean;
  /** Show the page again, for a page that's just been built. */
  reload: (frame: FrameModel) => void;
  rename: (frame: FrameModel, name: string) => void;
  /** Say something to the person, over the board. */
  tell: (text: string) => void;
  /** Record a change Claude suggested for `thread` (suggest_edits) on the element in `frameId`, linked to it. */
  suggest: (
    frameId: string,
    snap: ElementSnapshot,
    prop: StyleProp,
    value: string,
    scope: Scope | null,
    thread: string,
  ) => void;
}

/** The screen a choice is about, with the options already offered for it: what a new option is seen with. */
const withOptions = (frames: FrameModel[], source: FrameModel | undefined): FrameModel[] =>
  source ? [source, ...frames.filter((f) => f.optionOf === source.id)] : [];

/** What came of swapping a built draft for its page, for the tool that waits to hear it. */
function swapped(data: unknown, swapPage: Options['swapPage']): ShellOutcome {
  const { from, to } = (data ?? {}) as { from?: unknown; to?: unknown };
  if (typeof from !== 'string' || !isPath(to)) return { error: 'That is not a page of the app.' };
  return swapPage(from, to) ? {} : { error: 'The board is still opening. Call promote_draft again in a moment.' };
}

/**
 * What Claude proposes over MCP. Variants (propose_variant): a named variant of
 * the screen it names, starting as that screen's version, with each change read
 * against the element as the source screen shows it. Suggestions for a comment
 * thread (suggest_edits): unsent edits on the thread's element in an ordinary
 * screen of its page, previewed for the user to check and send. Returns the
 * handler for the inspectors' `described` replies.
 */
function useProposals(opts: Options): (msg: Described) => void {
  const latest = useLatest(opts);
  const { snapshotOf, onDescribed } = useDescribe(opts.inspectors);

  const build = async (p: Proposal): Promise<ShellOutcome> => {
    const o = latest.current;
    const source = sourceFrame(p, o.frames, o.names, o.active);
    if (!source) return { error: `No screen shows "${p.screen}".` };
    const variant = o.addVariant(source, p.name);
    if (!variant) return { error: 'The board has no room for another variant.' };
    o.fork(source, variant);
    o.reveal(variant, [source]);
    const sourceGroup = o.groupOf(source.id);
    const skipped: string[] = [];
    for (const c of p.changes) {
      const snap = await snapshotOf(source.id, c.selector);
      if (snap) latest.current.propose(variant, sourceGroup, snap, c.prop, c.value, scopeOf(c.breakpoint));
      else skipped.push(c.selector);
    }
    return { skipped };
  };

  const suggestEdits = async (s: Suggestion): Promise<ShellOutcome> => {
    const frame = latest.current.frames.find((f) => !f.variant && samePage(f.path, s.page));
    if (!frame) return { error: THREAD_PAGE_NOT_SHOWN };
    const snap = await snapshotOf(frame.id, s.selector);
    if (!snap) return { error: THREAD_ELEMENT_GONE };
    for (const c of s.changes) latest.current.suggest(frame.id, snap, c.prop, c.value, scopeOf(c.breakpoint), s.thread);
    return {};
  };

  const showAgain = (shown: FrameModel, r: ScreenRequest, source: FrameModel | undefined) => {
    const o = latest.current;
    if (source && shown.id !== source.id) o.tagOption(shown, redrawnAs(source.id, r, shown, o.frames));
    else if (shown.optionOf && r.adds) o.tagOption(shown, redrawnAs(shown.optionOf, r, shown, o.frames));
    if (r.name) o.rename(shown, r.name);
    if (r.height !== undefined) o.setHeight(shown.id, r.height);
    o.reload(shown);
    o.reveal(shown, withOptions(o.frames, source));
  };

  /** Add the screen, or show the one that's already there; what was done is told to the tool that asked. */
  const addScreen = async (r: ScreenRequest): Promise<ShellOutcome> => {
    const o = latest.current;
    if (!isPath(r.page)) return { error: `${r.page} is not a page path.` };
    const source = optionSource(r.optionOf, o.frames);
    // An option goes at its screen's size, unless Claude says otherwise.
    const device = r.device ?? source?.device ?? DEFAULT_DEVICE.name;
    const shown = existingScreen({ ...r, device }, o.frames);
    if (shown) {
      showAgain(shown, r, source);
      return { existed: true };
    }
    if (o.frames.length >= MAX_SCREENS) return { error: boardFullWhy(o.frames.length) };
    const frame = o.addScreen(r.page, device, r.name, source && optionMark(r, source), r.height);
    if (!frame) return { error: "The canvas couldn't add that screen." };
    o.reveal(frame, withOptions(o.frames, source));
    return await endOfAdd(frame, r.page);
  };

  /** Once the screen's page has said where it is: where it ended if not where asked, and, when another screen is there, telling the person. */
  const tellTwin = async (frame: FrameModel, asked: string) => {
    await firstAddresses.settled(frame.id);
    const o = latest.current;
    const nameOf = (f: FrameModel) => o.names.find((n) => n.frameId === f.id)?.name ?? f.device;
    const end = addEnd(o.frames, frame.id, asked, nameOf);
    const notice = end && twinNotice(nameOf(frame), asked, end);
    if (notice) o.tell(notice);
    return { end, told: !!notice };
  };

  /** What the add is answered with; a page that redirects later than that is still told to the person. */
  const endOfAdd = async (frame: FrameModel, asked: string): Promise<ShellOutcome> => {
    const { end, told } = await tellTwin(frame, asked);
    if (!told) watchLate(frame, asked, end?.page ?? asked);
    return end ? { movedTo: end } : {};
  };

  const watchLate = (frame: FrameModel, asked: string, at: string) => {
    // The wait ends early for a screen taken off the board, which has no page to watch.
    if (!latest.current.frames.some((f) => f.id === frame.id)) return;
    lateMoves.watch(frame.id, at, () => {
      void tellTwin(frame, asked).then(({ told }) => told && lateMoves.forget(frame.id));
    });
  };

  useClaimedEvent('add-screen', (data) => {
    const r = parseScreenRequest(data);
    if (r) answerWith(data, addScreen(r));
    else answerWith(data, Promise.resolve({ error: 'That is not a page of the app.' }));
  });

  // One tab swaps and says so; the others get the board it saves, as any change of another tab's.
  useClaimedEvent('swap-page', (data) => answerWith(data, Promise.resolve(swapped(data, latest.current.swapPage))));

  useClaimedEvent('propose-variant', (data) => {
    const p = parseProposal(data);
    if (p) answerWith(data, build(p));
  });

  useClaimedEvent('suggest-edits', (data) => {
    const s = parseSuggestion(data);
    if (s) answerWith(data, suggestEdits(s));
  });

  return onDescribed;
}

interface BoardProposals {
  frames: FrameModel[];
  names: NamedThing[];
  active: FrameModel | undefined;
  inspectors: Inspectors;
  boards: Pick<BoardApi, 'addScreen' | 'addVariant' | 'setFrameHeight' | 'updateFrame'>;
  edits: Pick<EditsApi, 'change' | 'fork' | 'groupOf' | 'propose'>;
  actions: Pick<BoardActionsApi, 'navigate' | 'reveal' | 'swapPage'>;
  tell: (text: string) => void;
}

/** Marks a screen as an option for `source`. */
const optionMark = ({ adds, component }: ScreenRequest, source: FrameModel): OptionMark => ({
  optionOf: source.id,
  adds,
  component,
});

/**
 * Variants Claude proposes over MCP (propose_variant) appear beside their screen; edits it suggests for a thread
 * (suggest_edits) preview as unsent edits.
 */
export function useBoardProposals({ frames, names, active, inspectors, boards, edits, actions, tell }: BoardProposals) {
  return useProposals({
    frames,
    names,
    active,
    inspectors,
    groupOf: edits.groupOf,
    addVariant: boards.addVariant,
    addScreen: boards.addScreen,
    setHeight: boards.setFrameHeight,
    swapPage: actions.swapPage,
    reload: (frame) => actions.navigate(frame.id, frame.path),
    rename: (frame, name) => boards.updateFrame(frame.id, { name }),
    tell,
    tagOption: (frame, option) => boards.updateFrame(frame.id, option),
    fork: edits.fork,
    propose: edits.propose,
    suggest: (frameId, el, prop, value, scope, thread) =>
      edits.change({ kind: 'element', frameId, el }, prop, value, scope, thread),
    reveal: actions.reveal,
  });
}
