import path from 'node:path';
import type { Approval } from '../../src/shared/claude.ts';
import { DRAFT_FOLDER } from '../../src/shared/drafts.ts';
import { DENIED_BY_RULE, type DenyRules } from './denyRules.ts';
import { FileClaims, fileOf } from './fileClaims.ts';
import { realPath } from './realPath.ts';
import { coversCommands, type Grant, grantFor, RunGrants } from './runGrants.ts';

/** What Claude Code expects back from a permission tool. */
type Decision = { behavior: 'allow'; updatedInput: Record<string, unknown> } | { behavior: 'deny'; message: string };

type Input = Record<string, unknown>;

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

const DENIED = 'The person said no on the canvas. Do not try again; say what you would have done.';
const NO_ANSWER = "Nobody answered on the canvas in time. Don't try again; say what you would have done.";

const OVER = 'This run is over on the canvas, so nothing more is allowed for it.';

/** For a file the other run going is changing: refused rather than waited for, so two can never wait for each other. */
export const CLAIMED =
  'Another request from the canvas is changing this file right now. Leave the file as it is, do not try again, and say in your reply that you left it, so the person can ask again once the other is done.';

/** How long a request waits for an answer. */
export const APPROVAL_TIMEOUT = 30 * 60 * 1000;
/** Past this it's not something a person can read before saying yes, so it isn't asked. */
export const MAX_DETAIL = 200_000;

const TOO_LONG = `That's too long to show the person for a yes. Do it in smaller pieces, each under ${MAX_DETAIL} characters.`;

/**
 * Drafts aren't the project's source and can be undone, so changing one needs no yes. Everything else does, including
 * a link in the drafts folder that leads out of it, which a repository can bring with it.
 */
export function isDraftChange(tool: string, input: Input, root: string): boolean {
  if (!FILE_TOOLS.has(tool) || typeof input.file_path !== 'string') return false;
  const real = realPath(path.resolve(root, input.file_path));
  if (!real) return false;
  const relative = path.relative(path.join(root, DRAFT_FOLDER), real);
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** What a file tool would change, since the path alone doesn't say: an added `postinstall` is just "package.json". */
function fileChange(input: Input): string {
  if (typeof input.content === 'string') return input.content;
  if (typeof input.old_string !== 'string' && !Array.isArray(input.edits)) return '';
  const edits = Array.isArray(input.edits) ? (input.edits as Input[]) : [input];
  return edits.map((e) => `- ${text(e.old_string)}\n+ ${text(e.new_string)}`).join('\n\n');
}

/** A file's name for the person deciding, which says so if a link makes it some other file. */
function fileShown(file: string, root: string): string {
  const shown = path.relative(root, path.resolve(root, file));
  const real = realPath(path.resolve(root, file));
  const realRoot = realPath(root) ?? root;
  if (real === path.join(realRoot, shown)) return shown;
  return `${shown} (a link: this really changes ${real ?? 'a file it would create, wherever the link leads'})`;
}

/** Characters that don't show or that reorder the text around them, written out, so what's read is what would run. */
const withHiddenShown = (text: string) =>
  text.replace(/[^\P{C}\n\t]/gu, (c) => `\\u{${c.codePointAt(0)?.toString(16)}}`);

/** What a tool would do, for the person deciding. */
export const approvalDetail = (input: Input, root: string): string => withHiddenShown(rawDetail(input, root));

function rawDetail(input: Input, root: string): string {
  if (typeof input.command === 'string') return input.command;
  if (typeof input.file_path === 'string') {
    const file = fileShown(input.file_path, root);
    const change = fileChange(input);
    return change ? `${file}\n\n${change}` : file;
  }
  return typeof input.url === 'string' ? input.url : JSON.stringify(input);
}

/** What one run asks through: its requests are held to its own rules, and to what the person allowed for it alone. */
export interface RunApprovals {
  /**
   * Waits for the person, for so long, and for as long as the caller is there (`gone`) to hear the answer. `offerRun`
   * lets the person say yes for the rest of the run to a plain change of a project file, or to every command where
   * they run in a sandbox (`grantFor`): only for the agent whose tool names that means something for, and never for
   * a fetch, a request to reach the network, or anything else. What one of the person's own deny rules names is
   * refused first, before a draft's change, a yes for the run or the person can allow it, and so is a change of a file
   * another run has (fileClaims.ts). Once the run is over everything is refused.
   */
  request(tool: string, input: Input, gone?: AbortSignal, offerRun?: boolean): Promise<Decision>;
}

/** A run that may still ask. */
interface Run {
  /** The turn it answers. */
  id: string;
  /** The person's own deny rules, as they were when it started (denyRules.ts). */
  denied: DenyRules;
  /** What the person allowed for it, if anything: in memory, and gone when it ends. */
  grants: RunGrants;
  over: boolean;
}

interface Waiting {
  /** Without `forRun`, which can stop being offered while it waits. */
  approval: Omit<Approval, 'forRun'>;
  run: Run;
  input: Input;
  resolve: (d: Decision) => void;
  /** What a yes for the rest of the run would cover, when one was offered. */
  grant: Grant | null;
  /** Lets go of what's watching for the request to end some other way. */
  release: () => void;
}

const allow = (input: Input): Decision => ({ behavior: 'allow', updatedInput: input });
const deny = (message: string): Decision => ({ behavior: 'deny', message });

/**
 * Requests waiting for the person's answer, from every run. Each holds a tool call open until it comes. A run asks
 * through a view of its own (`of`), so nothing allowed for one is allowed for another. While two go, a file one of them
 * was allowed to change is refused to the other, and a yes for every command is neither offered nor honoured, since a
 * command can write any file and nothing here can tell which.
 */
export class Approvals {
  private seq = 0;
  private readonly waiting = new Map<string, Waiting>();
  private readonly runs = new Map<string, Run>();
  private readonly claims: FileClaims;

  constructor(
    private readonly root: string,
    private readonly onChange: () => void,
    private readonly timeout = APPROVAL_TIMEOUT,
    /** Whether commands run in a sandbox here, which a yes for every command depends on. */
    private readonly sandboxed: () => boolean = () => false,
  ) {
    this.claims = new FileClaims(root);
  }

  list(): Approval[] {
    return [...this.waiting.values()].map(({ approval, grant }) => {
      const offered = this.usable(grant);
      return offered ? { ...approval, forRun: offered.scope } : approval;
    });
  }

  /** What a yes for the run may cover as things are now: not every command, while two runs go. */
  private usable(grant: Grant | null): Grant | null {
    return grant && coversCommands(grant) && this.runs.size > 1 ? null : grant;
  }

  /** What a run about to start asks through, held to these rules. One already there by that id is over. */
  of(runId: string, denied: DenyRules): RunApprovals {
    this.endRun(runId, OVER);
    const run: Run = { id: runId, denied, grants: new RunGrants(), over: false };
    this.runs.set(runId, run);
    return {
      request: async (tool, input, gone, offerRun = false) => {
        const grant = offerRun ? grantFor(tool, input, this.root, this.sandboxed()) : null;
        return this.decided(run, tool, input, grant) ?? this.ask(run, tool, input, grant, gone);
      },
    };
  }

  /** What needs nobody asked: refused, or allowed already. In this order, so that a refusal always wins. */
  private decided(run: Run, tool: string, input: Input, grant: Grant | null): Decision | null {
    if (run.over) return deny(OVER);
    if (run.denied.refuses(tool, input)) return deny(DENIED_BY_RULE);
    const file = fileOf(tool, input);
    if (file && this.claims.isTaken(run.id, file)) return deny(CLAIMED);
    if (isDraftChange(tool, input, this.root)) return this.allowed(run, tool, input);
    if (approvalDetail(input, this.root).length > MAX_DETAIL) return deny(TOO_LONG);
    return run.grants.covers(this.usable(grant)) ? this.allowed(run, tool, input) : null;
  }

  /** A yes, which makes the file it changes this run's: whatever the other run was asking about it is refused. */
  private allowed(run: Run, tool: string, input: Input): Decision {
    const file = fileOf(tool, input);
    if (!file) return allow(input);
    return this.claim(run.id, file) ? allow(input) : deny(CLAIMED);
  }

  /**
   * Make a file this run's, by a yes or because the canvas is about to write it for the run (a draft). False when the
   * other has it. Whatever the other was asking about it is refused.
   */
  claim(runId: string, file: string): boolean {
    if (!this.claims.claim(runId, file)) return false;
    for (const [id, w] of [...this.waiting]) {
      const its = w.run.id === runId ? null : fileOf(w.approval.tool, w.input);
      if (its && this.claims.isTaken(w.run.id, its)) this.settle(id, () => deny(CLAIMED));
    }
    return true;
  }

  private ask(run: Run, tool: string, input: Input, grant: Grant | null, gone?: AbortSignal): Promise<Decision> {
    return new Promise((resolve) => {
      const id = `a${++this.seq}`;
      const refuse = (message: string) => () => this.settle(id, () => deny(message));
      const timer = setTimeout(refuse(NO_ANSWER), this.timeout);
      timer.unref();
      const left = refuse('The request was dropped.');
      gone?.addEventListener('abort', left, { once: true });
      const release = () => {
        clearTimeout(timer);
        gone?.removeEventListener('abort', left);
      };
      const detail = approvalDetail(input, this.root);
      this.waiting.set(id, { approval: { id, turn: run.id, tool, detail }, run, input, resolve, release, grant });
      this.onChange();
    });
  }

  private settle(id: string, decide: (w: Waiting) => Decision): boolean {
    const w = this.waiting.get(id);
    if (!w) return false;
    this.waiting.delete(id);
    w.release();
    w.resolve(decide(w));
    this.onChange();
    return true;
  }

  /**
   * The person's answer. Returns whether that request was still waiting. A yes `forRun` also covers what the request
   * offered (the same kind of change in the same folder, or every command) for the run that asked, until it ends; it
   * does nothing for a request that offers none, so a forged answer can't widen what was asked about.
   */
  answer(id: string, allowed: boolean, forRun = false): boolean {
    return this.settle(id, (w) => {
      if (!allowed) return deny(DENIED);
      const grant = this.usable(w.grant);
      if (forRun && grant) w.run.grants.keep(grant);
      return this.allowed(w.run, w.approval.tool, w.input);
    });
  }

  /**
   * A run is over, however it ended: what it was waiting on is refused, and so is anything it still asks, and nothing
   * allowed for it carries on into another. Every other run's requests go on waiting.
   */
  endRun(runId: string, message: string): void {
    const run = this.runs.get(runId);
    if (!run) return;
    run.over = true;
    run.grants.clear();
    this.runs.delete(runId);
    const its = [...this.waiting].filter(([, w]) => w.run === run);
    for (const [id] of its) this.settle(id, () => deny(message));
  }

  /** The run's process has gone too: the files it was changing are free. */
  release(runId: string): void {
    this.claims.release(runId);
  }
}
