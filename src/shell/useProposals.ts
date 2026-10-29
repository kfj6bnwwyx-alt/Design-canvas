import { useRef } from 'react';
import { type NamedThing, resolveName } from '../shared/names.ts';
import { type Proposal, parseProposal } from '../shared/proposal.ts';
import type { ElementSnapshot, InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { type FrameModel, samePage } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Scope } from './edits.ts';
import { useServerEvent } from './serverEvents.ts';
import { useLatest } from './useLatest.ts';
import { DEVICES } from './viewport.ts';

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
}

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

/**
 * Build the variants Claude proposes (propose_variant): a named variant of the
 * screen it names, starting as that screen's version, with each change read
 * against the element as the source screen shows it. Returns the handler for
 * the inspectors' `described` replies.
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
      const device = c.breakpoint ? DEVICES.find((d) => d.name === c.breakpoint) : undefined;
      const scope = device ? { breakpoint: device.name, media: device.media } : null;
      latest.current.propose(variant, sourceGroup, snap, c.prop, c.value, scope);
    }
  };

  useServerEvent('propose-variant', (data) => {
    const p = parseProposal(data);
    if (p) build(p).catch(() => {});
  });

  return (msg) => {
    waiting.current.get(msg.requestId)?.(msg);
    waiting.current.delete(msg.requestId);
  };
}
