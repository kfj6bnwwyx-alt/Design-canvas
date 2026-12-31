import type { PrivateSetting } from '../../src/shared/privateSelectors.ts';
import { MAX_SNAPSHOT, parseSnapshotUpload } from '../../src/shared/snapshots.ts';
import { fail, json, readJson, refuse } from '../http.ts';
import { type SnapshotFiles, StillPrivate } from '../snapshots.ts';
import { answer, api, at, type Handler, type Route } from './route.ts';

/** A snapshot as JSON: its bytes, with room for quotes and line breaks written as two characters each. */
const MAX_SNAPSHOT_BODY = MAX_SNAPSHOT * 2 + 4096;

/** `PUT` a page's snapshot, sent by the shell from what a screen's inspector wrote out. */
function putSnapshot(snapshots: SnapshotFiles): Handler {
  return (req, res) => {
    if (!snapshots.on) return json(res, { error: 'This canvas keeps no snapshots.' }, 409);
    return readJson(req, MAX_SNAPSHOT_BODY)
      .then((body) => {
        const upload = parseSnapshotUpload(body);
        if (!upload)
          return json(res, { error: 'expected a page, its width, its markup and where it was scrolled to' }, 400);
        return snapshots.write(upload).then(
          (info) => json(res, info),
          // What is private in it is the person's to know of: it's said, where another refusal only means "not now".
          (err: Error) => (err instanceof StillPrivate ? json(res, { error: err.message }, 422) : fail(res, err)),
        );
      })
      .catch((err: Error) => refuse(res, err));
  };
}

/** What the project leaves out, as the board is told it; nothing where it names nothing. */
export async function leaveOutSaid(read: () => Promise<PrivateSetting>): Promise<{ leaveOut?: PrivateSetting }> {
  const leaveOut = await read();
  return leaveOut.problem !== null || leaveOut.selectors.length > 0 ? { leaveOut } : {};
}

/** The board's last-seen snapshots: whether it keeps them, the list, what the project leaves out of them, and a page's new one. */
export function snapshotRoutes({ snapshots }: { snapshots: SnapshotFiles }): Route[] {
  const list = async () => {
    const all = await snapshots.list();
    return { on: snapshots.on, snapshots: all, ...(await leaveOutSaid(snapshots.privateSetting)) };
  };
  return [
    at(api('snapshots'), (_req, res) => answer(res, list()), 'GET'),
    at(api('snapshots'), putSnapshot(snapshots), 'PUT'),
  ];
}
