import fs from 'node:fs';
import path from 'node:path';
import type { Approval } from '../../src/shared/claude.ts';
import { DRAFT_FOLDER } from '../../src/shared/drafts.ts';
import { type Grant, grantFor, RunGrants } from './runGrants.ts';

/** What Claude Code expects back from a permission tool. */
export type Decision =
  | { behavior: 'allow'; updatedInput: Record<string, unknown> }
  | { behavior: 'deny'; message: string };

type Input = Record<string, unknown>;

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

const DENIED = 'The person said no on the canvas. Do not try again; say what you would have done.';
const NO_ANSWER = "Nobody answered on the canvas in time. Don't try again; say what you would have done.";

/** How long a request waits for an answer. */
export const APPROVAL_TIMEOUT = 30 * 60 * 1000;
/** Past this it's not something a person can read before saying yes, so it isn't asked. */
export const MAX_DETAIL = 200_000;

const TOO_LONG = `That's too long to show the person for a yes. Do it in smaller pieces, each under ${MAX_DETAIL} characters.`;

const isLink = (file: string) => {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

/**
 * Where a path really leads, for a file that may not exist yet. Null for a link that leads nowhere yet: writing through
 * one creates its target, wherever that is.
 */
function realPath(file: string): string | null {
  try {
    return fs.realpathSync(file);
  } catch {
    if (isLink(file)) return null;
    const parent = path.dirname(file);
    if (parent === file) return file;
    const real = realPath(parent);
    return real && path.join(real, path.basename(file));
  }
}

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

interface Waiting {
  approval: Approval;
  input: Input;
  resolve: (d: Decision) => void;
  /** What a yes for the rest of the run would cover, when one was offered. */
  grant: Grant | null;
  /** Lets go of what's watching for the request to end some other way. */
  release: () => void;
}

/** Requests waiting for the person's answer. Each holds a tool call open until it comes. */
export class Approvals {
  private seq = 0;
  private readonly waiting = new Map<string, Waiting>();
  /** What the person allowed for the run in progress, if anything: in memory, and gone when it ends. */
  private readonly grants = new RunGrants();

  constructor(
    private readonly root: string,
    private readonly onChange: () => void,
    private readonly timeout = APPROVAL_TIMEOUT,
    /** Whether commands run in a sandbox here, which a yes for every command depends on. */
    private readonly sandboxed: () => boolean = () => false,
  ) {}

  list(): Approval[] {
    return [...this.waiting.values()].map((w) => w.approval);
  }

  /**
   * Waits for the person, for so long, and for as long as the caller is there (`gone`) to hear the answer. `offerRun`
   * lets the person say yes for the rest of the run to a plain change of a project file, or to every command where
   * they run in a sandbox (`grantFor`): only for the agent whose tool names that means something for, and never for
   * a fetch, a request to reach the network, or anything else.
   */
  request(tool: string, input: Input, gone?: AbortSignal, offerRun = false): Promise<Decision> {
    if (isDraftChange(tool, input, this.root)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
    const detail = approvalDetail(input, this.root);
    if (detail.length > MAX_DETAIL) return Promise.resolve({ behavior: 'deny', message: TOO_LONG });
    const grant = offerRun ? grantFor(tool, input, this.root, this.sandboxed()) : null;
    if (this.grants.covers(grant)) return Promise.resolve({ behavior: 'allow', updatedInput: input });
    return new Promise((resolve) => {
      const id = `a${++this.seq}`;
      const refuse = (message: string) => () => this.settle(id, () => ({ behavior: 'deny', message }));
      const timer = setTimeout(refuse(NO_ANSWER), this.timeout);
      timer.unref();
      const left = refuse('The request was dropped.');
      gone?.addEventListener('abort', left, { once: true });
      const release = () => {
        clearTimeout(timer);
        gone?.removeEventListener('abort', left);
      };
      const approval: Approval = { id, tool, detail, ...(grant && { forRun: grant.scope }) };
      this.waiting.set(id, { approval, input, resolve, release, grant });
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
   * offered (the same kind of change in the same folder, or every command) until the run ends; it does nothing for a request that offered
   * none, so a forged answer can't widen what was asked about.
   */
  answer(id: string, allowed: boolean, forRun = false): boolean {
    return this.settle(id, (w) => {
      if (!allowed) return { behavior: 'deny', message: DENIED };
      if (forRun && w.grant) this.grants.keep(w.grant);
      return { behavior: 'allow', updatedInput: w.input };
    });
  }

  /** Nobody's left to answer: the run stopped. */
  denyAll(message: string): void {
    for (const id of [...this.waiting.keys()]) this.settle(id, () => ({ behavior: 'deny', message }));
  }

  /** The run is over, however it ended: nothing allowed for it carries on into the next. */
  endRun(message: string): void {
    this.grants.clear();
    this.denyAll(message);
  }
}
