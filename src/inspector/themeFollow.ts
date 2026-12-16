// What follows the page's own theme changes (SPEC.md, "Tokens"): the board's Tokens panel, which is told to read the
// page again, and the selection, whose fields name the tokens in force and are measured again. The root is looked at
// only while one of them is there (rootWatch.ts).

import type { InspectorMessage } from '../shared/protocol.ts';
import { RootWatch } from './rootWatch.ts';

interface Selection {
  readonly selected: Element | null;
  report(): void;
}

export class ThemeFollow {
  private following = false;
  private readonly watch: RootWatch;

  constructor(
    doc: Document,
    private readonly picker: Selection,
    private readonly send: (msg: InspectorMessage) => void,
    gap?: number,
  ) {
    this.watch = new RootWatch(
      doc,
      () => this.following || !!picker.selected,
      () => this.changed(),
      gap,
    );
  }

  /** Whether the board's Tokens panel wants to hear of the root changing. */
  follow(on: boolean): void {
    this.following = on;
    this.watch.update();
  }

  /** The selection was made or let go: the root is looked at while there is one. */
  selectionChanged(): void {
    this.watch.update();
  }

  get watching(): boolean {
    return this.watch.watching;
  }

  private changed(): void {
    if (this.following) this.send({ type: 'root-changed' });
    if (this.picker.selected) this.picker.report();
  }
}
