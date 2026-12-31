// Copying the selection's name when it's asked for (⇧C, the menu's Copy name). The panel's name control does the
// copying, with its own feedback, and may only come to be drawn with the ask: so the ask is taken, once, rather than
// heard as it happens.

import type { FrameModel } from '../model/board.ts';
import { type NamedThing, selectionName } from './names.ts';
import type { Selection } from './selection.ts';

export interface CopyAsk {
  taken: boolean;
}

export const newAsk = (): CopyAsk => ({ taken: false });

/** True for the one who gets to copy. */
export function takeAsk(ask: CopyAsk | null): boolean {
  if (!ask || ask.taken) return false;
  ask.taken = true;
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface Asked {
  selection: Selection | null;
  names: NamedThing[];
  frames: FrameModel[];
  /** The interface is hidden: there's no name control, and no panel is to be turned or opened for one. */
  hidden: boolean;
  /** Show the name in the panel and have it copy itself. */
  ask: () => void;
  failed: (why: string) => void;
}

/** A screen or an element has a name to copy. */
export function copyNameAsked({ selection, names, frames, hidden, ask, failed }: Asked): void {
  if (selection?.kind !== 'element' && selection?.kind !== 'frame') return;
  if (!hidden) {
    ask();
    return;
  }
  copyText(selectionName(selection, names, frames)).then((ok) => ok || failed('Couldn’t copy the name.'));
}
