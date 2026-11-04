import { ClaudeRuns } from '../claude/runs.ts';
import type { ClaudeOnCanvas } from '../claudeOnCanvas.ts';
import type { EventStream } from '../events.ts';
import { MCP_PATH } from '../mcp.ts';
import type { ReviewOptions } from '../proxy.ts';
import { LOOPBACK } from './servers.ts';

interface RunsWiring {
  root: string;
  token: string;
  /** The `claude` command; without it, Claude only comes in over MCP. */
  claudeBin?: string;
  review?: ReviewOptions;
  events: EventStream;
  claude: ClaudeOnCanvas;
  /** The canvas's port, known for certain once it's listening. */
  shellPort: () => number;
}

/** Why Claude can't be run from this canvas, if so. */
function whyNoRuns({ claudeBin, review }: Pick<RunsWiring, 'claudeBin' | 'review'>): string | undefined {
  if (!claudeBin) return 'Claude is switched off on this canvas.';
  if (review) {
    return "Claude doesn't run while reviewing a deployed site: its pages aren't yours, and there's no source here to change.";
  }
  return undefined;
}

/** Claude working from the board, with its saved conversation loaded. */
export async function startRuns(w: RunsWiring): Promise<ClaudeRuns> {
  const runs = new ClaudeRuns({
    root: w.root,
    bin: w.claudeBin ?? 'claude',
    mcpUrl: () => `http://${LOOPBACK}:${w.shellPort()}${MCP_PATH}`,
    token: w.token,
    disabled: whyNoRuns(w),
    onState: (state) => w.events.send('claude', state),
    setStatus: w.claude.setStatus,
  });
  await runs.load();
  return runs;
}
