// The project's `.canvas/routes.json` (src/shared/routeSetting.ts): which param routes are one page for edits, as the
// person says it, on the board or by hand.

import {
  changedLists,
  parseRouteSetting,
  ROUTES_FILE,
  type RouteChange,
  type RouteSetting,
  unreadableRouteSetting,
} from '../src/shared/routeSetting.ts';
import { BadRequest } from './http.ts';
import { canvasFile, writeOwnFile } from './ownFile.ts';
import { readSettingFile, watchSetting } from './settingFile.ts';

export class RouteSettingFile {
  // One change at a time: each is made to what the one before it left.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly root: string) {}

  // Arrow functions, so they can be handed on alone.
  readonly read = (): Promise<RouteSetting> =>
    readSettingFile(this.root, ROUTES_FILE, parseRouteSetting, unreadableRouteSetting);

  /** Make a change and save it. A file that can't be read is never written over: the change is refused with the reason. */
  readonly change = (change: RouteChange): Promise<RouteSetting> => {
    const done = this.queue.then(() => this.make(change));
    this.queue = done.catch(() => {});
    return done;
  };

  /** Call `changed` when what the file says changes. Returns a function that stops listening. */
  watch(changed: () => void, wait?: number): () => void {
    return watchSetting(this.root, this.read, changed, wait);
  }

  private async make(change: RouteChange): Promise<RouteSetting> {
    const now = await this.read();
    if (now.problem) throw new BadRequest(now.problem, 409);
    const next = changedLists(now, change);
    if (typeof next === 'string') throw new BadRequest(next, 409);
    await writeOwnFile(this.root, canvasFile(this.root, ROUTES_FILE), `${JSON.stringify(next, null, 2)}\n`);
    return { ...next, problem: null };
  }
}
