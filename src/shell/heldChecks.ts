// Applied edits that were looked for and left Applied (verdict.ts). One that no screen can show is held until something
// that could change the answer does: its changes, the screens it's checked in, or a load of their pages. One whose
// element the check's own reload took away waits to be seen again, however often a page loads meanwhile (the dialog it
// was in is closed after each), and isn't reloaded for a second time.

import type { Check } from './verify.ts';

interface Held {
  reason: string;
  /** The element was gone: ask the screens now and then whether it's back. */
  missing: boolean;
  at: string;
}

export class HeldChecks {
  private readonly held = new Map<string, Held>();
  private readonly seenAgain = new Set<string>();

  constructor(private readonly loads: (frameId: string) => number) {}

  /** What a check of these changes in these screens would be run against. */
  private at(changes: unknown, checks: readonly Check[], missing: boolean): string {
    const asked = JSON.stringify(changes);
    if (missing) return asked;
    return `${asked} ${checks.map(({ frameId }) => `${frameId}:${this.loads(frameId)}`).join(' ')}`;
  }

  hold(id: string, changes: unknown, checks: readonly Check[], reason: string, missing: boolean): void {
    this.held.set(id, { reason, missing, at: this.at(changes, checks, missing) });
  }

  /** Whether the edit is still held: nothing that could change the answer has happened. */
  holds(id: string, changes: unknown, checks: readonly Check[]): boolean {
    const was = this.held.get(id);
    return !!was && was.at === this.at(changes, checks, was.missing);
  }

  reason(id: string): string | undefined {
    return this.held.get(id)?.reason;
  }

  missing(id: string): boolean {
    return !!this.held.get(id)?.missing;
  }

  /** The check reloaded a screen for this edit: once is enough, however it is checked again. */
  reloaded(id: string): void {
    this.seenAgain.add(id);
  }

  /** A screen shows the lost element again: check it, without another reload. */
  found(id: string): void {
    this.held.delete(id);
    this.seenAgain.add(id);
  }

  /** Whether the check already reloaded for this edit. */
  reloadedBefore(id: string): boolean {
    return this.seenAgain.has(id);
  }

  /** The edit isn't applied any more: nothing is held of it. */
  forget(id: string): void {
    this.held.delete(id);
    this.seenAgain.delete(id);
  }
}
