import path from 'node:path';
import type { AgentId } from '../../src/shared/claude.ts';
import type { Agent } from '../agents/types.ts';
import { runsAtOnce } from '../claude/runLanes.ts';
import { ClaudeRuns } from '../claude/runs.ts';
import type { ClaudeOnCanvas } from '../claudeOnCanvas.ts';
import type { EventStream } from '../events.ts';
import { isThisMachine } from '../http.ts';
import { MCP_PATH } from '../mcp.ts';
import { isProtectedRoot } from '../protectedRoot.ts';
import type { ReviewOptions } from '../proxy.ts';
import type { ClosedPorts } from './ownPorts.ts';
import { LOOPBACK } from './servers.ts';

interface RunsWiring {
  root: string;
  /** The `claude` command; without it, Claude only comes in over MCP. */
  claudeBin?: string;
  /** The other agents on this machine. */
  otherAgents?: Agent[];
  /** The one to use, if it was asked for by name. */
  agent?: AgentId;
  review?: ReviewOptions;
  /** What the canvas shows. */
  target: URL;
  noApp?: boolean;
  /** The person said the project's folder is the source of the deployed site (`CanvasOptions.sourceHere`). */
  sourceHere?: boolean;
  events: EventStream;
  claude: ClaudeOnCanvas;
  /** What the project leaves out of what Claude is given of a page. */
  leaveOut?: () => readonly string[];
  /** The canvas's port, known for certain once it's listening. */
  shellPort: () => number;
  /** All the canvas listens on, which its runs can't reach. */
  ownPorts: () => ClosedPorts;
}

type Where = Pick<RunsWiring, 'review' | 'target' | 'noApp' | 'sourceHere'>;

const isElsewhere = ({ review, target, noApp }: Where) => !!review || (!noApp && !isThisMachine(target.hostname));

/** The host of the deployed site whose source is here, where Claude works on that; undefined for an app on this machine. */
export const deployedTo = (w: Where): string | undefined =>
  w.sourceHere && isElsewhere(w) ? w.target.host : undefined;

/**
 * What the board and the terminal say where Claude works on a deployed site's source, naming both sides; null
 * anywhere else, or where it won't run. The folder by its name alone: the path isn't for the board.
 */
export function sourceHereNotice(w: Where & Pick<RunsWiring, 'root'>, unavailable: string | null): string | null {
  const host = deployedTo(w);
  if (!host || unavailable) return null;
  return (
    `Claude changes the folder "${path.basename(w.root)}", which you said deploys to ${host}. Changes show there ` +
    'after a deploy. What you select, comment on or send from its pages goes to Claude.'
  );
}

/** Why Claude can't work on the source of a deployed site from here, though the person said it's here. */
function whyNotSource({ noApp, root, agent }: Pick<RunsWiring, 'noApp' | 'root' | 'agent'>): string | undefined {
  if (noApp) return "Claude can't work on a deployed site's source with no app (--no-app).";
  if (isProtectedRoot(root)) {
    return `Claude doesn't take ${root} for a site's source: it's a home or root folder. Name the project with --project.`;
  }
  // What each may do was worked out for an app on this machine, and only Claude's limits were looked at again.
  if (agent && agent !== 'claude') return "Only Claude can work on a deployed site's source.";
  return undefined;
}

/** Why Claude can't be run from this canvas, if so. */
export function whyNoRuns({
  claudeBin,
  review,
  target,
  noApp,
  root,
  sourceHere,
  agent,
}: Pick<RunsWiring, 'claudeBin' | 'review' | 'target' | 'noApp' | 'root' | 'sourceHere' | 'agent'>):
  | string
  | undefined {
  if (!claudeBin) return 'Claude is switched off on this canvas.';
  // The rules keeping secrets from a run's commands are patterns, starting with this folder's path.
  if (/[*?[\]{}]/.test(root)) {
    return `Claude doesn't run in a folder with any of * ? [ ] { } in its path, since its commands could then read your secrets: ${root}`;
  }
  // What's on its pages would go into prompts, and a page Claude was shown would tell that site what it asked for.
  if (isElsewhere({ review, target, noApp })) {
    if (sourceHere) return whyNotSource({ noApp, root, agent });
    return (
      "Claude doesn't run for a site on another machine: its pages aren't yours, and there's no source here to change. " +
      'If this folder is the source of that site, start the canvas with --source-here.'
    );
  }
  return undefined;
}

/** Claude working from the board, with its saved conversation loaded. */
export async function startRuns(w: RunsWiring): Promise<ClaudeRuns> {
  const runs = new ClaudeRuns({
    root: w.root,
    bin: w.claudeBin ?? 'claude',
    mcpUrl: () => `http://${LOOPBACK}:${w.shellPort()}${MCP_PATH}`,
    ownPorts: w.ownPorts,
    leaveOut: w.leaveOut,
    disabled: whyNoRuns(w),
    others: deployedTo(w) ? [] : w.otherAgents,
    deployedTo: deployedTo(w),
    agent: w.agent,
    atOnce: runsAtOnce(process.env.CANVAS_RUNS_AT_ONCE),
    onState: (state) => w.events.send('claude', state),
    setStatus: w.claude.setStatus,
  });
  await runs.load();
  return runs;
}
