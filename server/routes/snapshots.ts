import { MAX_SNAPSHOT, parseSnapshotUpload } from '../../src/shared/snapshots.ts';
import { json, readJson, refuse } from '../http.ts';
import type { SnapshotFiles } from '../snapshots.ts';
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
        return answer(res, snapshots.write(upload));
      })
      .catch((err: Error) => refuse(res, err));
  };
}

/** The board's last-seen snapshots: whether it keeps them, the list, what the project leaves out of them, and a page's new one. */
export function snapshotRoutes({ snapshots }: { snapshots: SnapshotFiles }): Route[] {
  const list = async () => {
    const all = await snapshots.list();
    const leaveOut = await snapshots.privateSetting();
    const says = leaveOut.problem !== null || leaveOut.selectors.length > 0;
    return { on: snapshots.on, snapshots: all, ...(says && { leaveOut }) };
  };
  return [
    at(api('snapshots'), (_req, res) => answer(res, list()), 'GET'),
    at(api('snapshots'), putSnapshot(snapshots), 'PUT'),
  ];
}
