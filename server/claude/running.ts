import type { AgentRun } from '../agents/types.ts';
import type { RunApprovals } from './approvals.ts';
import type { Look } from './lookOnly.ts';
import type { Lane } from './runLanes.ts';

/** A run in progress, by the turn it answers. */
export interface Running extends Lane {
  run: AgentRun;
  /** What its MCP requests carry (`RUN_HEADER`): its own, so that one run is never taken for another. */
  token: string;
  approvals: RunApprovals;
  /** It started beside another, so it's no part of the conversation: not carrying it on, and not carried on from. */
  beside: boolean;
  /** Set when it was asked only to look, for as long as it goes: a run never becomes another kind. */
  look?: Look;
  /** When it started, by the clock `performance.now()` reads. */
  at: number;
}

/** The runs whose process is there, a stopped one included until it has gone. */
export class RunningRuns {
  private readonly runs = new Map<string, Running>();

  get size(): number {
    return this.runs.size;
  }

  list(): Running[] {
    return [...this.runs.values()];
  }

  get(id: string): Running | undefined {
    return this.runs.get(id);
  }

  /** The one that was given this token. */
  byToken(token: string): Running | undefined {
    return this.list().find((r) => r.token === token);
  }

  /** The only one there is; undefined with none, or with two, where nothing says which is meant. */
  only(): Running | undefined {
    return this.runs.size === 1 ? this.list()[0] : undefined;
  }

  add(run: Running): void {
    this.runs.set(run.id, run);
  }

  delete(id: string): void {
    this.runs.delete(id);
  }

  /** The canvas is closing, with no time to wait. */
  killAll(): void {
    for (const { run } of this.runs.values()) run.kill();
  }
}
