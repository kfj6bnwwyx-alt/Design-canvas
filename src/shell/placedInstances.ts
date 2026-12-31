// What each screen said of the instances an edit to a component previews on: whether it has any, so that one with none
// may rest and isn't woken, and whether there are more than are previewed. View state, for the page a screen is on.

import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { reachPlace } from '../shared/componentReach.ts';
import type { InspectorMessage } from '../shared/protocol.ts';

type Placed = Extract<InspectorMessage, { type: 'placed' }>;
type Said = Pick<Placed, 'place' | 'count' | 'capped' | 'settled'>;

export class PlacedInstances {
  private readonly screens = new Map<string, { path: string; said: Map<string, Said> }>();
  private readonly listeners = new Set<() => void>();
  private changes = 0;

  heard(frameId: string, path: string, { id, place, count, capped, settled }: Placed): void {
    let at = this.screens.get(frameId);
    if (at?.path !== path) {
      at = { path, said: new Map() };
      this.screens.set(frameId, at);
    }
    at.said.set(id, { place, count, capped, settled });
    this.changed();
  }

  /** The screen left the board: what its page said goes with it. */
  forget(frameId: string): void {
    if (this.screens.delete(frameId)) this.changed();
  }

  /** Whether the screen's page, once it had arrived, said it has none. */
  hasNone(t: Pick<TrackedEdit, 'elementId' | 'edit'>, f: FrameModel): boolean {
    const said = this.of(t, f);
    return !!said?.settled && said.count === 0;
  }

  /** Whether a page on the board has more of them than are previewed. */
  isCapped(t: TrackedEdit, frames: readonly FrameModel[]): boolean {
    return frames.some((f) => !!this.of(t, f)?.capped);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  version = (): number => this.changes;

  private changed(): void {
    this.changes++;
    for (const l of this.listeners) l();
  }

  /** What the screen said of the edit where it is now: not of another page, nor of the place it was made at before. */
  private of(t: Pick<TrackedEdit, 'elementId' | 'edit'>, f: FrameModel): Said | undefined {
    const at = this.screens.get(f.id);
    const said = at?.path === f.path ? at.said.get(t.elementId) : undefined;
    return said?.place === reachPlace(t.edit) ? said : undefined;
  }
}

/** The shell's own. */
export const placedInstances = new PlacedInstances();
