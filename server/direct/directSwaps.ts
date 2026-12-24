// Writing an edit that is only class swaps to the project's source, for the person who asked for it, and putting it back
// (SPEC.md section 6b). The one caller of `swapInSourceFile`, which is all that can change a source file.

import {
  type ClassSwap,
  type DirectPutBack,
  type DirectWrite,
  NOT_WRITTEN,
  type NotWritten,
  type SwapRefusal,
} from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { CANVAS } from '../activity.ts';
import type { EditStore } from '../edits.ts';
import { isFileError } from '../ownFile.ts';
import { type PlacedSwap, SOURCE_REFUSED, type SourceRefusal, swapInSourceFile } from '../sourceFile.ts';
import { planFor } from './findSwap.ts';
import { SwapJournal, undoing } from './journal.ts';

interface Options {
  root: string;
  edits: Pick<EditStore, 'get' | 'wrote' | 'setStatus'>;
  /** Whether an agent is working from the board: both could be changing the same file. */
  isWorking: () => boolean;
  /** Where an edit is written; for tests. */
  plan?: typeof planFor;
}

const refusal = (reason: NotWritten, why: string = NOT_WRITTEN[reason]): SwapRefusal => ({
  refused: { reason, why, count: 0 },
});

const listed = (swaps: ClassSwap[]): string => swaps.map(({ from, to }) => `${from} → ${to}`).join(', ');
const plain = (swaps: PlacedSwap[]): ClassSwap[] => swaps.map(({ from, to }) => ({ from, to }));

export class DirectSwaps {
  private readonly journal = new SwapJournal();
  private last: Promise<unknown> = Promise.resolve();
  private readonly plan: typeof planFor;

  constructor(private readonly o: Options) {
    this.plan = o.plan ?? planFor;
  }

  /** Find the one place an edit's classes are written, again, and swap them there. */
  write(edit: Edit): Promise<DirectWrite> {
    return this.inTurn(async () => {
      const busy = this.whyNotNow(edit.id);
      if (busy) return refusal(busy);
      const answer = await this.plan(this.o.root, edit);
      if ('refused' in answer) return answer;
      const { file, line, hash, swaps } = answer.plan;
      // Looking takes a while, in which someone may have sent the edit or asked for something.
      const since = this.whyNotNow(edit.id);
      if (since) return refusal(since);
      const written = await this.swap(file, hash, swaps);
      if ('refused' in written) return written;
      this.journal.wrote(edit.id, { file, line, swaps, hash: written.hash }, hash);
      this.o.edits.wrote(edit, `Written by the canvas: ${file}:${line} ${listed(swaps)}`);
      return { written: { file, line, swaps: plain(swaps) } };
    });
  }

  /** Take back what was written for an edit, exactly, if the file still holds it. */
  putBack(id: string): Promise<DirectPutBack> {
    return this.inTurn(async () => {
      const busy = this.whyNotNow(id);
      if (busy) return refusal(busy);
      const written = this.journal.get(id);
      if (!written) return refusal('unknown');
      const { file, line, hash } = written;
      const swaps = undoing(written);
      const back = await this.swap(file, hash, swaps);
      if ('refused' in back) return back;
      this.journal.putBack(id, back.hash);
      this.notInSource(id, `Put back by the canvas: ${file}:${line} ${listed(swaps)}`);
      return { putBack: { file, line, swaps: plain(swaps) } };
    });
  }

  /** The source no longer has an edit's change: it failed, for the reason it had if it had one. */
  private notInSource(id: string, note: string): void {
    const { status, reason } = this.o.edits.get(id) ?? {};
    this.o.edits.setStatus(id, 'failed', status === 'failed' && reason ? `${reason} ${note}` : note, CANVAS);
  }

  private whyNotNow(id: string): NotWritten | null {
    if (this.o.isWorking()) return 'working';
    return this.o.edits.get(id)?.status === 'pending' ? 'pending' : null;
  }

  private async swap(file: string, hash: string, swaps: PlacedSwap[]): Promise<{ hash: string } | SwapRefusal> {
    const refused = (why: SourceRefusal) =>
      refusal(why === 'changed' ? 'changed' : 'refused', why === 'changed' ? undefined : SOURCE_REFUSED[why]);
    try {
      const answer = await swapInSourceFile(this.o.root, file, hash, swaps);
      return 'refused' in answer ? refused(answer.refused) : answer;
    } catch (err) {
      // A folder that can't be written in, or a full disk. The error's own words have a path in them.
      if (isFileError(err)) return refusal('refused');
      throw err;
    }
  }

  /** One at a time: a write is found, made and noted before the next is looked for. */
  private inTurn<T>(act: () => Promise<T>): Promise<T> {
    const mine = this.last.then(act);
    this.last = mine.catch(() => {});
    return mine;
  }
}
