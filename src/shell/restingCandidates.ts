// The facts about each screen put together for resting.ts (`planResting`), from what the board and the stores know.
// Plain: useResting.ts gathers the facts and acts on the plan.

import type { FrameModel } from './board.ts';
import { deviceOf, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import type { Candidate } from './resting.ts';
import { boxInView } from './restingFacts.ts';
import type { View } from './viewport.ts';

/** What the board knows, as plain lookups. */
export interface Facts {
  frames: readonly FrameModel[];
  sizes: Record<string, Size>;
  view: View;
  stage: Size;
  /** The screens in use right now. */
  using: ReadonlySet<string>;
  /** The screens that need their live page whatever their snapshot shows (restingNeeds.ts). */
  needsPage: ReadonlySet<string>;
  /** When each screen was last in use. */
  lastUsed: ReadonlyMap<string, number>;
  /** Whether each screen's page is out of its live page now (resting, or waking). */
  resting: (frameId: string) => boolean;
  /** Whether a screen's live page is loading under its snapshot. */
  waking: (frameId: string) => boolean;
  /** Whether someone used a screen in Interact since it loaded. */
  touched: (frameId: string) => boolean;
  loadedAt: (frameId: string) => number | null;
  wokeAt: (frameId: string) => number | null;
  /** When the last snapshot of a screen's page at its width was taken. */
  snapshotAt: (path: string, width: number) => number | null;
  /** When the page this screen shows changed in another screen's snapshot (`SnapshotChanges`), if it has. */
  staleSince?: (f: FrameModel) => number | null;
}

/** When a screen was last used: waking it counts, whatever woke it, or it would be put back to rest straight away. */
const lastUsedOf = (f: FrameModel, facts: Facts): number =>
  Math.max(facts.lastUsed.get(f.id) ?? 0, facts.wokeAt(f.id) ?? 0);

/** One screen as `planResting` takes it. */
/** Its page's own change in another screen, when it has one. */
function staleOf(f: FrameModel, facts: Facts): { staleSince?: number } {
  const at = facts.staleSince?.(f) ?? null;
  return at === null ? {} : { staleSince: at };
}

export function candidate(f: FrameModel, facts: Facts): Candidate {
  const { width, height } = sizeOf(f, facts.sizes);
  return {
    id: f.id,
    resting: facts.resting(f.id),
    waking: facts.waking(f.id),
    using: facts.using.has(f.id),
    lastUsed: lastUsedOf(f, facts),
    needsPage: facts.needsPage.has(f.id),
    atStart: !facts.touched(f.id),
    snapshotAt: facts.snapshotAt(f.path, deviceOf(f).width),
    loadedAt: facts.loadedAt(f.id),
    ...staleOf(f, facts),
    inView: boxInView({ x: f.x, y: f.y, width, height }, facts.view, facts.stage),
  };
}

export const candidates = (facts: Facts): Candidate[] => facts.frames.map((f) => candidate(f, facts));
