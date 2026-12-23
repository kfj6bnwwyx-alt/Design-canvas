// When a change in the editor is checked, that is written as Markdown and read back (`sourceDoc.ts`): at once, or after
// a pause in the typing when that would parse a block so large that typing would lag. Until then the change counts as
// unsaved, and whoever needs the text now (a save, closing, the page going) has it checked first (`flush`).

import type { Node as PmNode } from '@tiptap/pm/model';
import { isBlank } from './meaning.ts';

/** The size, in characters about, past which a block is checked after a pause: some 10 ms of parsing. */
export const LARGE = 20_000;
/** How long typing rests before a large block is checked. */
export const CHECK_AFTER = 300;

/** The blocks that are written, each with the one before it. A blank one is written as nothing. */
function withBefore(doc: PmNode): Map<PmNode, PmNode | null> {
  const out = new Map<PmNode, PmNode | null>();
  let before: PmNode | null = null;
  doc.forEach((block) => {
    if (isBlank(block)) return;
    out.set(block, before);
    before = block;
  });
  return out;
}

/**
 * The size of the largest block a change from `was` to `now` has read again: those that changed, and the ones either
 * side of them, which each is read with to see they stay apart.
 */
export function sizeToCheck(was: PmNode, now: PmNode): number {
  const known = withBefore(was);
  let size = 0;
  for (const [block, before] of withBefore(now)) {
    if (known.get(block) !== before) size = Math.max(size, block.nodeSize, before?.nodeSize ?? 0);
  }
  return size;
}

export class LaterCheck {
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * `seen`: the document as last checked. `check` checks it as it is now. `onWaiting` hears a check start to wait, with
   * the way to have it made now, and null once none does.
   */
  constructor(
    private seen: PmNode,
    private readonly check: () => void,
    private readonly onWaiting: (flush: (() => void) | null) => void,
  ) {}

  /** The document changed to `now`: it's checked at once, or once the typing pauses. */
  changed(now: PmNode) {
    const large = this.timer !== null || sizeToCheck(this.seen, now) > LARGE;
    this.seen = now;
    if (!large) return this.check();
    if (this.timer === null) this.onWaiting(this.flush);
    else clearTimeout(this.timer);
    this.timer = setTimeout(this.flush, CHECK_AFTER);
  }

  /** The check that's waiting, made now; nothing if none is. */
  readonly flush = () => {
    if (this.stop()) this.check();
  };

  /** The document was replaced by one that needs no check: the check that's waiting, if any, is dropped. */
  replaced(now: PmNode) {
    this.seen = now;
    this.stop();
  }

  private stop(): boolean {
    if (this.timer === null) return false;
    clearTimeout(this.timer);
    this.timer = null;
    this.onWaiting(null);
    return true;
  }
}
