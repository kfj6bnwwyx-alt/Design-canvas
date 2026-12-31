import type { AgentId } from '../../src/shared/claude.ts';
import type { RunChoice } from '../../src/shared/runChoice.ts';
import type { ClosedPorts } from '../canvas/ownPorts.ts';
import type { RunApprovals } from '../claude/approvals.ts';
import type { RunEnd } from '../claude/process.ts';
import type { StreamEvent } from '../claude/stream.ts';

/** What a run reports while it goes. Every agent's output is read into these. */
export type RunEvent = Exclude<StreamEvent, { type: 'result' }>;

export interface RunHears {
  onEvent: (event: RunEvent) => void;
  onEnd: (end: RunEnd) => void;
}

export interface AgentRun {
  /** Ask it to stop, and make it if it doesn't. */
  stop(): void;
  /** The canvas is going, with no time to wait. */
  kill(): void;
}

export interface RunSetup {
  /** The project's real path. */
  root: string;
  mcpUrl: string;
  /** This run's own: marks its MCP requests, for an agent whose permission tool is on the canvas's MCP server. */
  token: string;
  /** The host of the deployed site its screens show, where the source it changes is here; missing for a local app. */
  deployedTo?: string;
  /** The canvas's own ports, which no run may reach whatever it's allowed (server/claude/runNetwork.ts). */
  closedPorts: ClosedPorts;
  /** The conversation to carry on, if there is one. */
  sessionId?: string;
  prompt: string;
  /** The model and effort the person chose. Only ever given to Claude. */
  choice?: RunChoice;
  /**
   * It was asked only to look (server/claude/lookOnly.ts): the agent is started with as little as it can be, and
   * `approvals` refuses the rest without asking anybody.
   */
  look?: boolean;
  /** Where something needing a yes goes, for this run alone. */
  approvals: RunApprovals;
}

/** A coding agent the canvas can start from the board. */
export interface Agent {
  id: AgentId;
  /** Its name in the panel. */
  name: string;
  /** Why it can't be used here, or null when it can. */
  whyUnavailable(): Promise<string | null>;
  /**
   * What the person should know about how far a run is kept in here, or null. Any slow look at the project that its
   * runs need is taken here, ahead of the first.
   */
  caveat(root: string): Promise<string | null>;
  /** Whether a run failed because the conversation it was asked to carry on is gone. */
  isSessionGone(end: RunEnd): boolean;
  start(setup: RunSetup, hears: RunHears): AgentRun;
}
