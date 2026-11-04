import path from 'node:path';
import type { Approval } from '../../src/shared/claude.ts';
import { DRAFT_FOLDER } from '../../src/shared/drafts.ts';

/** What Claude Code expects back from a permission tool. */
export type Decision =
  | { behavior: 'allow'; updatedInput: Record<string, unknown> }
  | { behavior: 'deny'; message: string };

type Input = Record<string, unknown>;

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

const DENIED = 'The person said no on the canvas. Do not try again; say what you would have done.';

/** Drafts aren't the project's source and can be undone, so changing one needs no yes. Everything else does. */
export function isDraftChange(tool: string, input: Input, root: string): boolean {
  if (!FILE_TOOLS.has(tool) || typeof input.file_path !== 'string') return false;
  const relative = path.relative(path.join(root, DRAFT_FOLDER), path.resolve(root, input.file_path));
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** A few words on what a tool would do, for the person deciding. */
export function approvalDetail(input: Input, root: string): string {
  if (typeof input.command === 'string') return input.command.slice(0, 500);
  if (typeof input.file_path === 'string') return path.relative(root, path.resolve(root, input.file_path));
  return typeof input.url === 'string' ? input.url : JSON.stringify(input).slice(0, 500);
}

interface Waiting {
  approval: Approval;
  input: Input;
  resolve: (d: Decision) => void;
}

/** Requests waiting for the person's answer. Each holds a tool call open until it comes. */
export class Approvals {
  private seq = 0;
  private readonly waiting = new Map<string, Waiting>();

  constructor(
    private readonly root: string,
    private readonly onChange: () => void,
  ) {}

  list(): Approval[] {
    return [...this.waiting.values()].map((w) => w.approval);
  }

  request(tool: string, input: Input): Promise<Decision> {
    if (isDraftChange(tool, input, this.root)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
    return new Promise((resolve) => {
      const id = `a${++this.seq}`;
      const approval = { id, tool, detail: approvalDetail(input, this.root) };
      this.waiting.set(id, { approval, input, resolve });
      this.onChange();
    });
  }

  private settle(id: string, decide: (w: Waiting) => Decision): boolean {
    const w = this.waiting.get(id);
    if (!w) return false;
    this.waiting.delete(id);
    w.resolve(decide(w));
    this.onChange();
    return true;
  }

  /** The person's answer. Returns whether that request was still waiting. */
  answer(id: string, allowed: boolean): boolean {
    return this.settle(id, (w) =>
      allowed ? { behavior: 'allow', updatedInput: w.input } : { behavior: 'deny', message: DENIED },
    );
  }

  /** Nobody's left to answer: the run stopped. */
  denyAll(message: string): void {
    for (const id of [...this.waiting.keys()]) this.settle(id, () => ({ behavior: 'deny', message }));
  }
}
