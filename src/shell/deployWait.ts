// Edits applied while the screens show a deployed site: any target on another machine, under `--review` or not (SPEC.md,
// section 6). A change made in the source shows only after a deploy: a page that doesn't show it yet says nothing about whether it landed. Such an edit stays
// Applied and says what it waits for. It's looked at once for each load of its pages, and verified if they show it.

import type { Check } from './verify.ts';

/** The state in the edits list. */
export const WAITING_FOR_DEPLOY = 'Applied, waiting for a deploy';

/** What the waiting edit says in the list, and when it's checked. */
export const WAITS_FOR_DEPLOY =
  'The screens show the deployed site, which can’t show this change until it’s deployed. Once it is, reload the canvas and the edit is checked.';

/** How long a page is looked at after it loads, in ms: it may still be drawing. */
export const LOOK_FOR = 2000;

/** Which loads of which pages each applied edit was last looked for in. */
export class DeployLooks {
  private readonly seen = new Map<string, string>();

  constructor(private readonly loads: (frameId: string) => number) {}

  /** Whether the edit should be looked for now: not since these pages last loaded. Asking counts as looking. */
  due(id: string, checks: readonly Check[]): boolean {
    const at = checks.map(({ frameId }) => `${frameId}:${this.loads(frameId)}`).join(' ');
    if (this.seen.get(id) === at) return false;
    this.seen.set(id, at);
    return true;
  }

  /** The edit isn't applied any more (sent again, changed, verified): the next time it is, it's looked for afresh. */
  forget(id: string): void {
    this.seen.delete(id);
  }
}
