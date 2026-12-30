// What the canvas answers about components, with the index kept until the project's code changes.

import type { ComponentIndex, ElementAsked, Owner } from '../../src/shared/components.ts';
import { componentIndex } from './componentIndex.ts';
import { ownerOf } from './ownerOf.ts';

/** How long an index stands where nobody hears the project's code change. */
const UNHEARD_FOR = 5000;

interface Kept {
  stamp: number | null;
  at: number;
  index: Promise<ComponentIndex>;
}

export class ComponentReader {
  private kept: Kept | null = null;

  /** `stamp` counts the changes to the project's code, and is null while nobody is listening for them. */
  constructor(
    private readonly root: string,
    private readonly stamp: () => number | null,
    private readonly read: () => Promise<ComponentIndex> = () => componentIndex(root),
    private readonly now: () => number = Date.now,
  ) {}

  /** The index, read once however many ask while it is being read. */
  index(): Promise<ComponentIndex> {
    const stamp = this.stamp();
    const stands =
      this.kept && this.kept.stamp === stamp && (stamp !== null || this.now() - this.kept.at < UNHEARD_FOR);
    if (this.kept && stands) return this.kept.index;
    const index = this.read();
    this.kept = { stamp, at: this.now(), index };
    index.catch(() => (this.kept = null));
    return index;
  }

  async owner(el: ElementAsked): Promise<Owner> {
    return ownerOf(this.root, await this.index(), el);
  }
}
