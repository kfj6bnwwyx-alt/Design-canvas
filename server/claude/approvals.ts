import path from 'node:path';
import { type Approval, NETWORK_TOOL, type RefusedCommand } from '../../src/shared/claude.ts';
import { DRAFT_FOLDER, fileSlug } from '../../src/shared/drafts.ts';
import { answersInWords, askedQuestions, type Question } from '../../src/shared/question.ts';
import type { ClosedPorts } from '../canvas/ownPorts.ts';
import { refusalOf, TOLD } from './cantWork.ts';
import { cardNotes } from './cardNotes.ts';
import { alsoSaid, changesShown, fileShown, newText, withHiddenShown } from './changeShown.ts';
import { DENIED_BY_RULE, type DenyRules } from './denyRules.ts';
import { changesOf, filesOf, isOrdinary, plainFile } from './fileChanges.ts';
import { FileClaims } from './fileClaims.ts';
import { LOOKING_ONLY, readsProject } from './lookOnly.ts';
import { realPath } from './realPath.ts';
import { coversCommands, type Grant, grantFor, RunGrants } from './runGrants.ts';
import { CANVAS_CLOSED, namesCanvas, networkDetail } from './runNetwork.ts';

/** What Claude Code expects back from a permission tool. */
type Decision = { behavior: 'allow'; updatedInput: Record<string, unknown> } | { behavior: 'deny'; message: string };

type Input = Record<string, unknown>;

const DENIED = 'The person said no on the canvas. Do not try again; say what you would have done.';
const NO_ANSWER = "Nobody answered on the canvas in time. Don't try again; say what you would have done.";

/** The tool Claude Code gives Claude to ask the person something; its permission request is where the answer goes. */
export const QUESTION_TOOL = 'AskUserQuestion';

const GO_ON = 'Make the sensible choice yourself, do the work, and say what you assumed.';
const SKIPPED = `The person chose not to answer. Don't ask again. ${GO_ON}`;
const NOT_ANSWERED = `Nobody answered on the canvas in time. Don't ask again. ${GO_ON}`;
const NOT_SHOWN = `The canvas can't show that question: it takes one to four, each with its own words and a few different choices. ${GO_ON}`;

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
 * Drafts aren't the project's source and can be undone, so a plain change of one, or a new one, needs no yes. A draft is
 * a page the canvas shows as one: `<slug>.html` in the drafts folder itself, by the name it's shown under (`fileSlug`).
 * Everything else asks: any other file in that folder, which a tool that searches the whole project may run (Vitest does
 * a test there), a draft moved or deleted, one changed along with anything else, one that is another file too (a hard
 * link), a path with `..` in it, and a link, which the canvas shows as no draft and a repository can bring with it.
 */
export function isDraftChange(tool: string, input: Input, root: string): boolean {
  const file = plainFile(tool, input);
  const real = file && realPath(path.resolve(root, file));
  if (!real || !isOrdinary(real)) return false;
  const name = path.basename(real);
  return real === path.join(root, DRAFT_FOLDER, name) && name === path.basename(file) && fileSlug(name) !== null;
}

/** What a tool would do, for the person deciding. */
export const approvalDetail = (input: Input, root: string, tool = 'Edit'): string =>
  withHiddenShown(rawDetail(tool, input, root));

function rawDetail(tool: string, input: Input, root: string): string {
  if (tool === NETWORK_TOOL && typeof input.host === 'string') return networkDetail(input);
  const changes = tool === 'NotebookEdit' ? [] : changesOf(tool, input);
  const files = changes.length ? changesShown(changes, root, typeof input.command === 'string') : '';
  if (typeof input.command === 'string') return [input.command, files, alsoSaid(input)].filter(Boolean).join('\n\n');
  if (files) return files;
  if (typeof input.file_path === 'string')
    return [fileShown(input.file_path, root), newText(input)].filter(Boolean).join('\n\n');
  const isAddress = tool === 'WebFetch' || Object.keys(input).length === 1;
  return typeof input.url === 'string' && isAddress ? input.url : JSON.stringify(input);
}

/** A question as the person reads it, with nothing hidden in its words. */
const asShown = ({ question, header, choices, several }: Question): Question => ({
  question: withHiddenShown(question),
  ...(header && { header: withHiddenShown(header) }),
  choices: choices.map(({ label, description }) => ({
    label: withHiddenShown(label),
    ...(description && { description: withHiddenShown(description) }),
  })),
  several,
});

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
  /** Set for a run that was asked only to look (lookOnly.ts): hears what it was refused, for the person to see. */
  refused?: Refused;
  over: boolean;
}

/** Hears each thing a run that only looks was refused. */
type Refused = (tool: string, input: Input) => void;

interface Waiting {
  /** Without `forRun`, which can stop being offered while it waits. */
  approval: Omit<Approval, 'forRun'>;
  run: Run;
  input: Input;
  resolve: (d: Decision) => void;
  /** What a yes for the rest of the run would cover, when one was offered. */
  grant: Grant | null;
  /** The questions, when it's one to answer. */
  questions?: Question[];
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
    /** Whether they do for the agent chosen, whichever that is, so that a yes couldn't make some of them work. */
    private readonly confined: () => boolean = sandboxed,
    /** The canvas's own ports, which no yes covers. */
    private readonly ownPorts: () => ClosedPorts = () => [],
  ) {
    this.claims = new FileClaims(root);
  }

  private tellRefused: (turn: string, command: RefusedCommand) => void = () => {};

  /** Hear of a command refused with nobody asked, and the turn it was for, to show the person instead. */
  onRefused(hear: (turn: string, command: RefusedCommand) => void): void {
    this.tellRefused = hear;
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

  /**
   * What a run about to start asks through, held to these rules. One already there by that id is over. With `refused`
   * it was asked only to look: the person is asked nothing for it, and that hears what it may not do.
   */
  of(runId: string, denied: DenyRules, refused?: Refused): RunApprovals {
    this.endRun(runId, OVER);
    const run: Run = { id: runId, denied, grants: new RunGrants(), over: false, ...(refused && { refused }) };
    this.runs.set(runId, run);
    return {
      request: async (tool, input, gone, offerRun = false) => {
        // `offerRun` is Claude's alone, whose tool this is: another agent's by that name is a tool like any other.
        const isQuestion = offerRun && tool === QUESTION_TOOL;
        const grant = offerRun ? grantFor(tool, input, this.root, this.sandboxed()) : null;
        const decided = this.decided(run, tool, input, grant);
        if (decided) return decided;
        if (!isQuestion)
          return this.ask(run, tool, input, { grant, keptForRun: grant !== null && this.sandboxed() }, gone);
        const questions = askedQuestions(input);
        return questions ? this.ask(run, tool, input, { grant: null, questions }, gone) : deny(NOT_SHOWN);
      },
    };
  }

  /** What needs nobody asked: refused, or allowed already. In this order, so that a refusal always wins. */
  private decided(run: Run, tool: string, input: Input, grant: Grant | null): Decision | null {
    if (run.over) return deny(OVER);
    if (run.refused) return this.whenLooking(run, tool, input);
    if (run.denied.refuses(tool, input)) return deny(DENIED_BY_RULE);
    if (namesCanvas(tool, input, this.ownPorts())) return deny(CANVAS_CLOSED);
    const cant = this.confined() ? refusalOf(tool, input, this.root) : null;
    if (cant) {
      this.tellRefused(run.id, cant);
      return deny(TOLD[cant.why]);
    }
    if (this.isTaken(run.id, filesOf(tool, input))) return deny(CLAIMED);
    if (isDraftChange(tool, input, this.root)) return this.allowed(run, tool, input);
    if (approvalDetail(input, this.root, tool).length > MAX_DETAIL) return deny(TOO_LONG);
    return run.grants.covers(this.usable(grant)) ? this.allowed(run, tool, input) : null;
  }

  /** A run that only looks reads the project, within the person's own rules, and nobody is asked about the rest. */
  private whenLooking(run: Run, tool: string, input: Input): Decision {
    if (!readsProject(tool, input, this.root)) {
      run.refused?.(tool, input);
      return deny(LOOKING_ONLY);
    }
    return run.denied.refuses(tool, input) ? deny(DENIED_BY_RULE) : allow(input);
  }

  /** A yes, which makes the files it changes this run's: whatever the other run was asking about them is refused. */
  private allowed(run: Run, tool: string, input: Input): Decision {
    return this.claimAll(run.id, filesOf(tool, input)) ? allow(input) : deny(CLAIMED);
  }

  private isTaken(runId: string, files: string[]): boolean {
    return files.some((file) => this.claims.isTaken(runId, file));
  }

  /**
   * Make a file this run's, by a yes or because the canvas is about to write it for the run (a draft). False when the
   * other has it. Whatever the other was asking about it is refused.
   */
  claim(runId: string, file: string): boolean {
    return this.claimAll(runId, [file]);
  }

  /** The same for every file of one request: all of them, or none. */
  private claimAll(runId: string, files: string[]): boolean {
    if (this.isTaken(runId, files)) return false;
    for (const file of files) this.claims.claim(runId, file);
    for (const [id, w] of [...this.waiting]) {
      const its = w.run.id === runId ? [] : filesOf(w.approval.tool, w.input);
      if (this.isTaken(w.run.id, its)) this.settle(id, () => deny(CLAIMED));
    }
    return true;
  }

  private ask(
    run: Run,
    tool: string,
    input: Input,
    { grant, questions, keptForRun = false }: Pick<Waiting, 'grant' | 'questions'> & { keptForRun?: boolean },
    gone?: AbortSignal,
  ): Promise<Decision> {
    return new Promise((resolve) => {
      const id = `a${++this.seq}`;
      const refuse = (message: string) => () => this.settle(id, () => deny(message));
      const timer = setTimeout(refuse(questions ? NOT_ANSWERED : NO_ANSWER), this.timeout);
      timer.unref();
      const left = refuse('The request was dropped.');
      gone?.addEventListener('abort', left, { once: true });
      const release = () => {
        clearTimeout(timer);
        gone?.removeEventListener('abort', left);
      };
      const detail = approvalDetail(input, this.root, tool);
      const lines = questions
        ? { questions: questions.map(asShown) }
        : cardNotes(tool, input, this.root, { keptForRun, confined: this.confined() });
      const approval = { id, turn: run.id, tool, detail, ...lines };
      this.waiting.set(id, { approval, run, input, resolve, release, grant, questions });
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
    // A question takes an answer, not a yes; a no is choosing not to answer.
    if (allowed && this.waiting.get(id)?.questions) return false;
    return this.settle(id, (w) => {
      if (!allowed) return deny(w.questions ? SKIPPED : DENIED);
      const grant = this.usable(w.grant);
      if (forRun && grant) w.run.grants.keep(grant);
      return this.allowed(w.run, w.approval.tool, w.input);
    });
  }

  /**
   * A no from a page that has no key (server/pageKeys.ts), so for an approval alone: a question that is skipped tells the
   * run to choose for itself and go on.
   */
  refuse(id: string): boolean {
    return !this.waiting.get(id)?.questions && this.answer(id, false);
  }

  /**
   * The person's answers to a question, from untrusted JSON. The run gets its own input back with them in it, which is
   * how Claude Code takes them. Returns what was asked and answered and the turn it was for, or null when that isn't
   * waiting or isn't an answer to each of its questions, which leaves it waiting.
   */
  answerQuestion(
    id: string,
    answers: unknown,
  ): { turn: string; answered: { question: string; answer: string }[] } | null {
    const w = this.waiting.get(id);
    const said = w?.questions && answersInWords(w.questions, answers);
    if (!w?.questions || !said) return null;
    const answered = w.questions.map(({ question }, i) => ({ question, answer: said[i] }));
    const byQuestion = Object.fromEntries(answered.map((a) => [a.question, a.answer]));
    this.settle(id, () => allow({ ...w.input, answers: byQuestion }));
    return { turn: w.run.id, answered };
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
