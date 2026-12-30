// What the board knows of the component each selected element is in, and how far the person chose changes to it go. It
// is what an edit is given as it is made (`Edit.componentReach`), and what the switch shows. View state only: the choice
// is saved as part of an edit.

import type { ComponentDetail } from '../shared/components.ts';
import type { ComponentReach } from '../shared/edit.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { InstanceCounts } from './instanceCounts.ts';

export type ReachSubject = Pick<ComponentReach, 'name' | 'file' | 'line' | 'end' | 'usedIn' | 'inList'>;

type Counted = Extract<InspectorMessage, { type: 'reach-counted' }>;

/** How many elements are remembered: the last selected. */
const KEPT = 200;

export class ReachStore {
  private readonly subjects = new Map<string, ReachSubject>();
  private readonly choices = new Map<string, ComponentReach['reach']>();
  private readonly listeners = new Set<() => void>();
  private changes = 0;

  /** The component an element is written in, where it is certain; null once it isn't. */
  note(elementId: string, subject: Pick<ReachSubject, 'name' | 'file' | 'line' | 'end'> | null): void {
    const had = this.subjects.get(elementId);
    if (!subject) {
      if (had) this.subjects.delete(elementId);
      else return;
    } else {
      const same = had && had.name === subject.name && had.file === subject.file && had.line === subject.line;
      if (same && (subject.end === undefined || had.end === subject.end)) return;
      this.subjects.set(elementId, same ? { ...had, ...subject } : subject);
      for (const oldest of this.subjects.keys()) {
        if (this.subjects.size <= KEPT) break;
        this.subjects.delete(oldest);
      }
    }
    this.publish();
  }

  /** Where the element's instance is used, once a page has said. */
  place(elementId: string, { usedIn, inList }: Pick<ReachSubject, 'usedIn' | 'inList'>): void {
    const had = this.subjects.get(elementId);
    if (!had || (had.usedIn === usedIn && had.inList === inList)) return;
    const { usedIn: _, inList: __, ...subject } = had;
    this.subjects.set(elementId, { ...subject, ...(usedIn && { usedIn }), ...(inList && { inList }) });
    this.publish();
  }

  choose(elementId: string, reach: ComponentReach['reach']): void {
    if (this.choices.get(elementId) === reach) return;
    this.choices.set(elementId, reach);
    this.publish();
  }

  /** Forget the choices made, so that what is picked next goes to every instance. */
  everyNext(): void {
    if (!this.choices.size) return;
    this.choices.clear();
    this.publish();
  }

  chosen(elementId: string): ComponentReach['reach'] | undefined {
    return this.choices.get(elementId);
  }

  /** What an edit of the element carries: what the person chose, else what it `had`, else everywhere. */
  reachOf = ({ id }: { id: string }, had?: ComponentReach['reach']): ComponentReach | undefined => {
    const subject = this.subjects.get(id);
    return subject && { ...subject, reach: this.choices.get(id) ?? had ?? 'every' };
  };

  version = (): number => this.changes;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private publish(): void {
    this.changes++;
    for (const l of [...this.listeners]) l();
  }
}

/**
 * The element the count in hand is for, and how many tags the project writes for its component. No number where not all
 * the uses were read, since more side by side than were found may then be a use each, nor where not every instance can be
 * told on a page, since what is counted may then be parts of one.
 */
let asked: { elementId: string; written: number | null } | null = null;

/** Say which element the count is for, and what is known of its component. Gives how many tags of it were read. */
export function askingFor(
  elementId: string,
  detail: Pick<ComponentDetail, 'usedIn' | 'partial' | 'countable'>,
): number {
  const written = detail.usedIn.reduce((sum, u) => sum + u.count, 0);
  asked = { elementId, written: detail.partial || detail.countable !== 'yes' ? null : written };
  return written;
}

/** A screen's answer to the count in hand; the selected element's says where its instance is used. */
export function reachAnswered(frameId: string, msg: Counted): void {
  if (!asked || msg.requestId !== reachCounts.ask()?.requestId) return;
  const { place, ...found } = msg;
  reachCounts.answered(frameId, { ...found, type: 'instances-found' });
  // More side by side than the project writes tags: at least one of them is drawn over and over, as a list's rows are.
  if (place) {
    const inList = asked.written !== null && place.together > asked.written;
    reachStore.place(asked.elementId, { usedIn: place.usedIn, ...(inList && { inList: true }) });
  }
}

/** The shell's own. */
export const reachStore = new ReachStore();
/** The selected element's component counted on the board: a counter of its own, apart from the component page's. */
export const reachCounts = new InstanceCounts();
