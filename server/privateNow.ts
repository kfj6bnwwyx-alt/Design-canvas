// What the project leaves out (`.canvas/private.json`) as it stands, for what is written for Claude at once and can't
// wait for a file: kept as the file changes, and read again before anything is given over MCP.

import { onSlowSelector } from './privateSelect.ts';
import { readPrivateSetting, watchPrivateSetting } from './privateSetting.ts';

export interface PrivateNow {
  /** The project's selectors; everything (`*`) while they can't be read. */
  selectors: () => readonly string[];
  refresh: () => Promise<void>;
  stop: () => void;
}

/** `changed` is called once it has been read again. */
export async function followPrivate(root: string, changed: () => void, wait?: number): Promise<PrivateNow> {
  let now: readonly string[] = [];
  const refresh = async () => {
    const { selectors, problem } = await readPrivateSetting(root);
    now = problem ? ['*'] : selectors;
  };
  // Followed from before it's read, so a change in between isn't missed.
  const again = () => void refresh().then(changed);
  const stops = [watchPrivateSetting(root, again, wait), onSlowSelector(again)];
  await refresh();
  return { selectors: () => now, refresh, stop: () => stops.forEach((stop) => void stop()) };
}
