// What follows the page's own theme changes (SPEC.md, "Tokens"): the board's Tokens panel, which is told to read the
// page again. The root is looked at only while it follows (rootWatch.ts).

import type { InspectorMessage } from '../shared/protocol.ts';
import { RootWatch } from './rootWatch.ts';

export class ThemeFollow {
  private following = false;
  private readonly watch: RootWatch;

  constructor(
    doc: Document,
    private readonly send: (msg: InspectorMessage) => void,
    gap?: number,
  ) {
    this.watch = new RootWatch(
      doc,
      () => this.following,
      () => this.changed(),
      gap,
    );
  }

  /** Whether the board's Tokens panel wants to hear of the root changing. */
  follow(on: boolean): void {
    this.following = on;
    this.watch.update();
  }

  get watching(): boolean {
    return this.watch.watching;
  }

  private changed(): void {
    if (this.following) this.send({ type: 'root-changed' });
  }
}
