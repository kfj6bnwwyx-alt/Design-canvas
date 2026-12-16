import { alsoProblem } from './alsoScripts.ts';
import { isThisMachine } from './http.ts';

interface Setting {
  project: string;
  noApp: boolean;
  review: boolean;
  target: URL;
}

/** What is wrong with `--also` on this command line, or null: given or not, it only starts scripts next to a local app. */
export async function problemWithAlso(names: string[], s: Setting): Promise<string | null> {
  if (!names.length) return null;
  if (s.noApp) return '--also starts scripts next to the app, and --no-app has none';
  if (s.review) return '--also starts scripts next to the app on this machine, and --review shows a deployed site';
  if (!isThisMachine(s.target.hostname)) {
    return `--also starts scripts next to the app on this machine, and ${s.target.host} is not this machine`;
  }
  return alsoProblem(s.project, names);
}
