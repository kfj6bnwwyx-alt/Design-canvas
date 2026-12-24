import type { AgentId } from '../../src/shared/claude.ts';
import type { Agent } from '../agents/types.ts';
import { runsAtOnce } from '../claude/runLanes.ts';
import { ClaudeRuns } from '../claude/runs.ts';
import type { ClaudeOnCanvas } from '../claudeOnCanvas.ts';
import type { EventStream } from '../events.ts';
import { isThisMachine } from '../http.ts';
import { MCP_PATH } from '../mcp.ts';
import type { ReviewOptions } from '../proxy.ts';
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
  events: EventStream;
  claude: ClaudeOnCanvas;
  /** The canvas's port, known for certain once it's listening. */
  shellPort: () => number;
}

/** Why Claude can't be run from this canvas, if so. */
export function whyNoRuns({
  claudeBin,
  review,
  target,
  noApp,
  root,
}: Pick<RunsWiring, 'claudeBin' | 'review' | 'target' | 'noApp' | 'root'>): string | undefined {
  if (!claudeBin) return 'Claude is switched off on this canvas.';
  // The rules keeping secrets from a run's commands are patterns, starting with this folder's path.
  if (/[*?[\]{}]/.test(root)) {
    return `Claude doesn't run in a folder with any of * ? [ ] { } in its path, since its commands could then read your secrets: ${root}`;
  }
  // What's on its pages would go into prompts, and a page Claude was shown would tell that site what it asked for.
  if (review || (!noApp && !isThisMachine(target.hostname))) {
    return "Claude doesn't run for a site on another machine: its pages aren't yours, and there's no source here to change.";
  }
  return undefined;
}

/** Claude working from the board, with its saved conversation loaded. */
export async function startRuns(w: RunsWiring): Promise<ClaudeRuns> {
  const runs = new ClaudeRuns({
    root: w.root,
    bin: w.claudeBin ?? 'claude',
    mcpUrl: () => `http://${LOOPBACK}:${w.shellPort()}${MCP_PATH}`,
    disabled: whyNoRuns(w),
    others: w.otherAgents,
    agent: w.agent,
    // Only by an environment variable while two at once is being built.
    atOnce: runsAtOnce(process.env.CANVAS_RUNS_AT_ONCE),
    onState: (state) => w.events.send('claude', state),
    setStatus: w.claude.setStatus,
  });
  await runs.load();
  return runs;
}
