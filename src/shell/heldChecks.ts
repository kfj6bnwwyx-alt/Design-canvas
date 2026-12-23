// Applied edits that were looked for and left Applied (verdict.ts). Each is held until something that could change the
// answer does: its changes, the screens it's checked in, or a load of their pages.

import type { Check } from './verify.ts';

export class HeldChecks {
  private readonly held = new Map<string, { reason: string; at: string }>();

  constructor(private readonly loads: (frameId: string) => number) {}

  /** What a check of these changes in these screens would be run against. */
  private at(changes: unknown, checks: readonly Check[]): string {
    return `${JSON.stringify(changes)} ${checks.map(({ frameId }) => `${frameId}:${this.loads(frameId)}`).join(' ')}`;
  }

  hold(id: string, changes: unknown, checks: readonly Check[], reason: string): void {
    this.held.set(id, { reason, at: this.at(changes, checks) });
  }

  /** Whether the edit is still held: nothing that could change the answer has happened. */
  holds(id: string, changes: unknown, checks: readonly Check[]): boolean {
    return this.held.get(id)?.at === this.at(changes, checks);
  }

  reason(id: string): string | undefined {
    return this.held.get(id)?.reason;
  }

  /** The edit isn't applied any more: nothing is held of it. */
  forget(id: string): void {
    this.held.delete(id);
  }
}
