import { useRef } from 'react';
import { type NamedThing, resolveName } from '../shared/names.ts';
import { isPath } from '../shared/paths.ts';
import { type Proposal, parseProposal, parseScreenRequest, type ScreenRequest } from '../shared/proposal.ts';
import type { ElementSnapshot, InspectorMessage, ShellMessage, StyleProp } from '../shared/protocol.ts';
import { parseSuggestion, type Suggestion } from '../shared/suggestion.ts';
import { type FrameModel, samePage } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Scope } from './edits.ts';
import { useServerEvent } from './serverEvents.ts';
import type { useBoard } from './useBoard.ts';
import type { useBoardActions } from './useBoardActions.ts';
import type { useEdits } from './useEdits.ts';
import { useLatest } from './useLatest.ts';
import { DEFAULT_DEVICE, DEVICES } from './viewport.ts';

const DESCRIBE_TIMEOUT = 2000;

type Described = Extract<InspectorMessage, { type: 'described' }>;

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
  reveal: (frame: FrameModel) => void;
  addScreen: (path: string, device: string, name?: string, optionOf?: string) => FrameModel | null;
  /** Mark a screen shown again as an option for this one. */
  tagOption: (frame: FrameModel, optionOf: string) => void;
  swapPage: (from: string, to: string) => void;
  /** Show the page again, for a page that's just been built. */
  reload: (frame: FrameModel) => void;
  rename: (frame: FrameModel, name: string) => void;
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

const scopeOf = (breakpoint?: string): Scope | null => {
  const device = breakpoint ? DEVICES.find((d) => d.name === breakpoint) : undefined;
  return device ? { breakpoint: device.name, media: device.media } : null;
};

/** The screen a proposal names: a copied screen name, a page path, or else the active screen. */
export function sourceFrame(p: Proposal, frames: FrameModel[], names: NamedThing[], active?: FrameModel) {
  const found = resolveName(
    names.filter((n) => n.kind === 'screen'),
    p.screen,
  );
  const byName = 'match' in found ? frames.find((f) => f.id === found.match.frameId) : undefined;
  const byPath = p.screen.startsWith('/') ? frames.find((f) => !f.variant && samePage(f.path, p.screen)) : undefined;
  return byName ?? byPath ?? active;
}

/** A screen already showing what's asked for (an ordinary one, on that page at that size), so none is added twice. */
export function existingScreen(r: ScreenRequest, frames: FrameModel[]): FrameModel | undefined {
  const device = r.device ?? DEFAULT_DEVICE.name;
  return frames.find((f) => !f.variant && f.device === device && samePage(f.path, r.page));
}

/**
 * What Claude proposes over MCP. Variants (propose_variant): a named variant of
 * the screen it names, starting as that screen's version, with each change read
 * against the element as the source screen shows it. Suggestions for a comment
 * thread (suggest_edits): unsent edits on the thread's element in an ordinary
 * screen of its page, previewed for the user to check and send. Returns the
 * handler for the inspectors' `described` replies.
 */
export function useProposals(opts: Options): (msg: Described) => void {
  const latest = useLatest(opts);
  const waiting = useRef(new Map<string, (m: Described) => void>());
  const seq = useRef(0);

  const snapshotOf = (frameId: string, selector: string) =>
    new Promise<ElementSnapshot | null>((resolve) => {
      const requestId = `d${++seq.current}`;
      const timer = setTimeout(() => {
        waiting.current.delete(requestId);
        resolve(null);
      }, DESCRIBE_TIMEOUT);
      waiting.current.set(requestId, (m) => {
        clearTimeout(timer);
        resolve(m.element);
      });
      const msg: ShellMessage = { type: 'describe', requestId, selector };
      latest.current.inspectors.send(frameId, msg);
    });

  const build = async (p: Proposal) => {
    const o = latest.current;
    const source = sourceFrame(p, o.frames, o.names, o.active);
    if (!source) return;
    const variant = o.addVariant(source, p.name);
    if (!variant) return;
    o.fork(source, variant);
    o.reveal(variant);
    const sourceGroup = o.groupOf(source.id);
    for (const c of p.changes) {
      const snap = await snapshotOf(source.id, c.selector);
      if (!snap) continue; // not on that page: skipped rather than guessed
      latest.current.propose(variant, sourceGroup, snap, c.prop, c.value, scopeOf(c.breakpoint));
    }
  };

  const suggestEdits = async (s: Suggestion) => {
    const frame = latest.current.frames.find((f) => !f.variant && samePage(f.path, s.page));
    if (!frame) return;
    const snap = await snapshotOf(frame.id, s.selector);
    if (!snap) return; // the element isn't there any more: nothing to preview on
    for (const c of s.changes) latest.current.suggest(frame.id, snap, c.prop, c.value, scopeOf(c.breakpoint), s.thread);
  };

  const addScreen = (r: ScreenRequest) => {
    const o = latest.current;
    if (!isPath(r.page)) return;
    // An option goes at its screen's size, unless Claude says otherwise.
    const source = r.optionOf
      ? o.frames.find((f) => !f.variant && !f.optionOf && samePage(f.path, r.optionOf as string))
      : undefined;
    const device = r.device ?? source?.device ?? DEFAULT_DEVICE.name;
    const shown = existingScreen({ ...r, device }, o.frames);
    if (shown) {
      if (source && shown.id !== source.id) o.tagOption(shown, source.id);
      if (r.name) o.rename(shown, r.name);
      o.reload(shown);
      o.reveal(shown);
      return;
    }
    const frame = o.addScreen(r.page, device, r.name, source?.id);
    if (frame) o.reveal(frame);
  };

  useServerEvent('add-screen', (data) => {
    const r = parseScreenRequest(data);
    if (r) addScreen(r);
  });

  useServerEvent('swap-page', (data) => {
    const { from, to } = (data ?? {}) as { from?: unknown; to?: unknown };
    if (typeof from === 'string' && typeof to === 'string' && isPath(to)) latest.current.swapPage(from, to);
  });

  useServerEvent('propose-variant', (data) => {
    const p = parseProposal(data);
    if (p) build(p).catch(() => {});
  });

  useServerEvent('suggest-edits', (data) => {
    const s = parseSuggestion(data);
    if (s) suggestEdits(s).catch(() => {});
  });

  return (msg) => {
    waiting.current.get(msg.requestId)?.(msg);
    waiting.current.delete(msg.requestId);
  };
}

interface BoardProposals {
  frames: FrameModel[];
  names: NamedThing[];
  active: FrameModel | undefined;
  inspectors: Inspectors;
  boards: ReturnType<typeof useBoard>;
  edits: ReturnType<typeof useEdits>;
  actions: ReturnType<typeof useBoardActions>;
}

/**
 * Variants Claude proposes over MCP (propose_variant) appear beside their screen; edits it suggests for a thread
 * (suggest_edits) preview as unsent edits.
 */
export function useBoardProposals({ frames, names, active, inspectors, boards, edits, actions }: BoardProposals) {
  return useProposals({
    frames,
    names,
    active,
    inspectors,
    groupOf: edits.groupOf,
    addVariant: boards.addVariant,
    addScreen: boards.addScreen,
    swapPage: actions.swapPage,
    reload: (frame) => actions.navigate(frame.id, frame.path),
    rename: (frame, name) => boards.updateFrame(frame.id, { name }),
    tagOption: (frame, optionOf) => boards.updateFrame(frame.id, { optionOf }),
    fork: edits.fork,
    propose: edits.propose,
    suggest: (frameId, el, prop, value, scope, thread) =>
      edits.change({ kind: 'element', frameId, el }, prop, value, scope, thread),
    reveal: actions.reveal,
  });
}
