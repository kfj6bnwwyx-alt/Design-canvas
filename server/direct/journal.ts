// What the canvas wrote to the project's source this session, so that it can put exactly that back (SPEC.md section 6b).
// In memory only: what a file held before the canvas last started is nobody's word but the file's. Pure.

import type { Edit } from '../../src/shared/edit.ts';
import type { PlacedSwap } from '../sourceFile.ts';
import type { SwapPlan } from './swapPlan.ts';

/** One write: the classes where they are now, and the file's hash since the last thing the canvas did to it. */
export interface Written {
  file: string;
  line: number;
  hash: string;
  /** What was put in (`to`), and what it replaced (`from`), each where it is in the file as `hash` has it. */
  swaps: PlacedSwap[];
}

/** The most writes kept; the oldest are forgotten first. */
const MAX_KEPT = 200;

/** How far the text at `offset` moved by swaps made in the text it was in, or null when it was one of those replaced. */
function moved(offset: number, made: PlacedSwap[]): number | null {
  if (made.some((s) => s.offset === offset)) return null;
  return made.reduce((at, s) => (s.offset < offset ? at + s.to.length - s.from.length : at), offset);
}

/** Swaps as they are once made: each offset where its class is in the new text. */
const landed = (made: PlacedSwap[]): PlacedSwap[] =>
  made.map((s) => ({
    ...s,
    offset:
      moved(
        s.offset,
        made.filter((other) => other !== s),
      ) ?? s.offset,
  }));

/** The swaps that take a write back. */
export const undoing = ({ swaps }: Written): PlacedSwap[] =>
  swaps.map(({ offset, from, to }) => ({ offset, from: to, to: from }));

/** Where to take back a write, for an edit that asks for exactly that: every class it put in, back to what was there. */
export function wayBack(written: Written | undefined, edit: Edit): SwapPlan | null {
  if (!written || !edit.element) return null;
  const swaps = undoing(written);
  const asked = edit.changes.every(({ from, to }) => swaps.some((s) => s.from === from && s.to === to));
  if (!asked || swaps.length !== edit.changes.length) return null;
  const { file, line, hash } = written;
  return { file, line, hash, swaps };
}

/** The canvas's own writes, the latest of each edit, each kept true as the canvas writes to the same file again. */
export class SwapJournal {
  private readonly writes = new Map<string, Written>();

  get(edit: string): Written | undefined {
    return this.writes.get(edit);
  }

  /** The canvas swapped classes in a file that was `before`, for an edit; `swaps` are where they were then. */
  wrote(edit: string, { file, line, swaps, hash }: Written, before: string): void {
    this.follow(file, swaps, before, hash);
    this.writes.delete(edit);
    this.writes.set(edit, { file, line, hash, swaps: landed(swaps) });
    for (const oldest of [...this.writes.keys()].slice(0, -MAX_KEPT)) this.writes.delete(oldest);
  }

  /** The write of an edit was taken back, which left the file as `hash`. */
  putBack(edit: string, hash: string): void {
    const written = this.writes.get(edit);
    if (!written) return;
    this.writes.delete(edit);
    this.follow(written.file, undoing(written), written.hash, hash);
  }

  /**
   * Other writes to a file, as they are after one more. One whose file was something else by then stays as it was, and
   * so is refused; one whose class was written over is no longer there to take back.
   */
  private follow(file: string, made: PlacedSwap[], before: string, after: string): void {
    for (const [edit, written] of this.writes) {
      if (written.file !== file || written.hash !== before) continue;
      const swaps = written.swaps.flatMap((s) => {
        const offset = moved(s.offset, made);
        return offset === null ? [] : [{ ...s, offset }];
      });
      if (swaps.length < written.swaps.length) this.writes.delete(edit);
      else this.writes.set(edit, { ...written, hash: after, swaps });
    }
  }
}
