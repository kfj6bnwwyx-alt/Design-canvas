import path from 'node:path';
import type { AgentId } from '../src/shared/claude.ts';
import { detectProject } from './detect.ts';
import { isThisMachine } from './http.ts';
import { isProtectedRoot } from './protectedRoot.ts';

interface Setting {
  project: string;
  noApp: boolean;
  review: boolean;
  noClaude: boolean;
  agent?: AgentId;
  target: URL;
}

/** What the rest of the command line says that leaves nothing for `--source-here` to do, or null. */
function clash({ noApp, review, noClaude, agent, target }: Setting): string | null {
  if (noApp) return '--source-here is about a deployed site, and --no-app has none';
  if (!review && isThisMachine(target.hostname)) {
    return `--source-here is for a site on another machine or under --review, and ${target.host} is this machine, where Claude runs already`;
  }
  if (noClaude) return '--source-here lets Claude run from the board, and --no-claude turns that off';
  if (agent && agent !== 'claude') return `--source-here works with Claude only, not --agent ${agent}`;
  return null;
}

/**
 * What is wrong with `--source-here` on this command line, or null. It is what lets a run change a folder while the
 * screens show a site elsewhere, so it is only ever typed: nothing reads it from a file or the environment.
 */
export async function problemWithSourceHere(given: boolean, s: Setting): Promise<string | null> {
  if (!given) return null;
  const said = clash(s);
  if (said) return said;
  // The folder Claude would work in: a project above the one named, where there's one.
  const root = (await detectProject(s.project)).root ?? path.resolve(s.project);
  return isProtectedRoot(root)
    ? "--source-here needs the project's own folder, not a home or root folder: name it with --project"
    : null;
}
