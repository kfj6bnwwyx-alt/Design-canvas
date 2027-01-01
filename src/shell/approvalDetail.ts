import { type Approval, COMMAND_SCOPE, type Turn } from '../shared/claude.ts';
import { requestName, runningTurns } from './runsView.ts';

/** Past this many lines, what's being approved doesn't fit its box, and what's below the fold counts as much as the rest. */
const LONG_LINES = 12;
/** About as much as those lines hold in the panel, since one long line wraps to fill the box just the same. */
const LONG_CHARS = 500;

/** What to say about a request too long to read at a glance, or null when it isn't. */
export function longDetailNote(detail: string): string | null {
  const lines = detail.split('\n').length;
  const size =
    lines > LONG_LINES ? `${lines} lines` : detail.length > LONG_CHARS ? `${detail.length} characters` : null;
  return size && `${size}. Scroll through all of it before you allow it.`;
}

/**
 * Which request an approval is for, on one line: what the person asked, or what the canvas calls it when it asked for
 * them. Never the selector it was about, which says nothing to a person. Null for one the panel doesn't have.
 */
export function approvalFor(approval: Pick<Approval, 'turn'>, turns: Turn[]): string | null {
  const turn = turns.find((t) => t.id === approval.turn);
  return turn ? requestName(turn) : null;
}

/** Why a command asks each time while another run is going, for its card; null when there's nothing to say. */
export function besideNote(approval: Pick<Approval, 'tool'>, turns: Turn[]): string | null {
  const going = runningTurns(turns).length;
  return approval.tool === 'Bash' && going > 1 ? 'Another request is running too, so every command asks.' : null;
}

/**
 * What a yes "for this run" covers, in plain words, for the panel. A command's reaches further than a file change's, so
 * it says so: any command, unasked until the run ends, and each can change files in the project.
 */
export function runGrantNote(scope: string): string {
  if (scope === COMMAND_SCOPE) {
    return 'Allow for this run: any command, without asking again until this run ends. Each can change files in your project. The network, and commands that name what is used outside the sandbox, still ask.';
  }
  return `Allow for this run: ${scope}, until this run ends. Anything else still asks.`;
}

/** The tooltip on that button. */
export function runGrantTitle(scope: string): string {
  return scope === COMMAND_SCOPE
    ? 'Any command until this run ends, with no more asking, which can change files in your project. Reaching the network still asks.'
    : `${scope}, until this run ends. Commands and anything on the network still ask.`;
}
