// An applied edit whose element is gone after a reload or a closed dialog stays Applied until the element is seen
// again, or the person says what happened: the canvas can't tell a removal from a break, so it asks.

import type { EditStatus } from '../shared/edit.ts';

/** What the person said of an element that's gone. */
export type Said = 'removed' | 'broken';

const OUTCOMES: Record<Said, { status: EditStatus; reason: string }> = {
  removed: { status: 'verified', reason: 'Removed on purpose, as you said' },
  broken: { status: 'failed', reason: 'Something went wrong, as you said: the element was gone and not seen again' },
};

export const saidOutcome = (said: Said) => OUTCOMES[said];
