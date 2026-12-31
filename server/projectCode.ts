// The code a project's pages are made from, listened to: the project's own folder and the folders outside it that it
// declares (detect/outsideCode.ts), each by a watcher of its own (codeWatch.ts), told as one.

import type { CodeChange } from '../src/shared/codeChange.ts';
import { watchCode } from './codeWatch.ts';
import { outsideCode } from './detect/outsideCode.ts';
import { loadsEachModule } from './detect/unbundled.ts';

/** On Linux, where each folder needs a watcher, the most given to one folder outside the project. */
const OUTSIDE_FOLDERS = 200;

/**
 * Call `onChange` shortly after any of it changes, counted. The files are named only for a change in the project itself,
 * and only where pages load each module by itself: a page's list of modules says nothing of any other project. `onUnheard`: some of it can't be.
 */
export async function watchProjectCode(
  root: string,
  onChange: (change: CodeChange) => void,
  onUnheard?: () => void,
): Promise<() => void> {
  let count = 0;
  const tell = ({ from, at }: CodeChange, files?: string[]) =>
    onChange({ from, at, count: ++count, ...(files && { files }) });
  const inProject = async (change: CodeChange) => {
    const named = change.files && (await loadsEachModule(root));
    tell(change, named ? change.files : undefined);
  };
  // The project's own at once: finding the others takes a moment.
  const own = watchCode(root, (change) => void inProject(change), { onUnheard });
  const outside = (await outsideCode(root, onUnheard)).map((dir) =>
    watchCode(dir, (change) => tell(change), { maxFolders: OUTSIDE_FOLDERS, onUnheard }),
  );
  const stops = await Promise.all([own, ...outside]);
  return () => {
    for (const stop of stops) stop();
  };
}
