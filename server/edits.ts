import type { Actor, EditActivity } from '../src/shared/activity.ts';
import { withCleanReach } from '../src/shared/componentReach.ts';
import { EDIT_STATUSES, type Edit, type EditStatus } from '../src/shared/edit.ts';
import type { EditHolds } from '../src/shared/editHolds.ts';
import { cleanRejected, isEdit } from '../src/shared/editParse.ts';
import { isObject } from '../src/shared/guards.ts';
import { isId } from '../src/shared/ids.ts';
import type { RunChoice } from '../src/shared/runChoice.ts';
import { CANVAS } from './activity.ts';
import { EditTakes, isRunTaker } from './editTakes.ts';
import {
  canvasFile,
  isFileError,
  keepLocalFilesOutOfGit,
  readOwnFile,
  removeOwnFile,
  writeOwnFile,
} from './ownFile.ts';
import { warnIfFailed } from './warn.ts';

/** The note at the top of `.canvas/edits.json`, for an LLM (or person) reading the file without MCP. */
const FILE_NOTE =
  'Visual edits from the canvas, waiting to be applied to source. For each edit with status "pending": ' +
  'find the element (selector, classes, text, html; element.source, when set, is a hint of where it is: open it and confirm), change "from" to "to" for each change ' +
  '(with a CSS framework these are classes: "from" is the class that sets the property today, "to" the class to use), ' +
  'then report back through the canvas MCP tools mark_applied / mark_failed. An edit with a "token" instead of an "element" ' +
  "changes a design token's declaration (the @theme block in Tailwind 4, else the :root rule, in token.declaredIn when listed): " +
  'change that declaration from "from" (the declaration’s own text, or its computed value; token.computed is what the page showed) to "to", keeping its notation, and touch no element. With "token.added" true the project has no such token and "from" is empty: add one declaration with "to" (token.declaredIn, when listed, is only a suggestion of where; with Tailwind 4 a --color- name in a plain @theme, made if there is only @theme inline, else :root), change no other, or change its value if it is already there. An element edit may use it as bg-(--color-clay), or bg-clay once it is in @theme. An edit\'s "rejected" lists versions the user turned down: context only, never to be applied. ' +
  'This file is rewritten by the canvas.';

/**
 * Edits sent from the shell, by id, with their status: what Claude pulls over
 * MCP and what `.canvas/edits.json` mirrors. Every change is reported through
 * `onChange` (the shell hears it as a server-sent event).
 */
export class EditStore {
  private readonly edits = new Map<string, Edit>();
  private writing: Promise<void> = Promise.resolve();
  constructor(
    /** The project folder to write `.canvas/edits.json` in; null to keep edits in memory only. */
    private readonly root: string | null,
    private readonly onChange: (edits: Edit[]) => void,
    /** Each change of an edit's state, with who made it: the activity log's only source. */
    private readonly onEvent: (event: EditActivity, edit: Edit, who: Actor, detail?: string) => void = () => {},
    /** Someone sent edits: once for the send, however many it held. */
    private readonly onSent: (who: Actor, run?: RunChoice) => void = () => {},
    /** Who is applying which of them (editTakes.ts), and which asked threads are being answered. */
    readonly takes = new EditTakes(),
  ) {}

  /** Pick up edits saved by an earlier run, so a restart doesn't drop what Claude hasn't applied yet. */
  async load(): Promise<void> {
    if (!this.root) return;
    try {
      const text = await readOwnFile(this.root, canvasFile(this.root, 'edits.json'));
      for (const e of parseEdits(JSON.parse(text ?? ''))) this.edits.set(e.id, fromLastTime(e));
    } catch (err) {
      if (isFileError(err)) throw err;
      // no file, or not ours: start empty
    }
  }

  list(): Edit[] {
    return [...this.edits.values()];
  }

  get(id: string): Edit | undefined {
    return this.edits.get(id);
  }

  /** Who has each waiting edit, as the board is told: the run or a session, never which session. */
  holds(): EditHolds {
    const held = this.takes.holders(this.pending().map((e) => e.id));
    return Object.fromEntries(
      held.map(({ id, by, until }) => [id, { by: isRunTaker(by.id) ? 'run' : 'session', until }]),
    );
  }

  pending(): Edit[] {
    return this.list().filter((e) => e.status === 'pending');
  }

  /** The waiting edits nobody has taken, which whoever asks next is given. */
  free(): Edit[] {
    const taken = this.holds();
    return this.pending().filter((e) => !taken[e.id]);
  }

  /**
   * Send (or resend) edits: each becomes `pending`, replacing whatever was stored under its id. `run`: what Claude is to
   * run with, for the run that starts on them.
   */
  send(edits: Edit[], who: Actor = ANYONE, run?: RunChoice): void {
    for (const e of edits) {
      const { reason: _r, note: _n, ...rest } = e;
      const sent: Edit = { ...rest, status: 'pending', sentAt: Date.now() };
      this.edits.set(e.id, sent);
      // Sent again, it's for whoever asks next.
      this.takes.release(e.id);
      this.onEvent('sent', sent, who);
    }
    this.changed();
    if (edits.length) this.onSent(who, run);
  }

  /**
   * An edit the canvas wrote to source itself (server/direct/): applied, as one Claude says it applied, and checked in
   * the page like one. It never waits for anybody, so no run starts for it and Claude is never given it.
   */
  wrote(edit: Edit, note: string): void {
    const { reason: _, ...rest } = edit;
    const written: Edit = { ...rest, status: 'applied', note, sentAt: Date.now() };
    this.edits.set(edit.id, written);
    this.takes.release(edit.id);
    this.onEvent('applied', written, CANVAS, note);
    this.changed();
  }

  /** Move an edit to a new status. Returns the updated edit, or an error message. */
  setStatus(id: string, status: EditStatus, detail?: string, who: Actor = ANYONE): Edit | string {
    const e = this.edits.get(id);
    if (!e) return `No edit with id ${id}. Call get_pending_edits for the current list.`;
    const next: Edit = { ...e, status };
    delete next.reason;
    // A failure says why; so does a check the person decided by hand.
    if ((status === 'failed' || status === 'verified') && detail) next.reason = detail;
    if (status === 'applied' && detail) next.note = detail;
    if (status === 'pending') delete next.note;
    this.edits.set(id, next);
    this.takes.release(id);
    if (status !== 'pending') this.onEvent(status, next, who, detail);
    this.changed();
    return next;
  }

  /** Withdraw edits (discarded in the canvas before Claude got to them); no ids withdraws all. */
  remove(ids?: string[], who: Actor = ANYONE): void {
    for (const id of ids ?? [...this.edits.keys()]) {
      const e = this.edits.get(id);
      if (!e) continue;
      this.edits.delete(id);
      this.takes.release(id);
      this.onEvent('withdrawn', e, who);
    }
    this.changed();
  }

  /** Withdraw those of these that are still waiting and nobody has taken: what someone is applying stays theirs. */
  takeBack(ids: string[], who: Actor = ANYONE): void {
    const free = this.free().filter((e) => ids.includes(e.id));
    if (free.length)
      this.remove(
        free.map((e) => e.id),
        who,
      );
  }

  /** Resolves once `.canvas/edits.json` reflects every change so far (for tests). */
  flushed(): Promise<void> {
    return this.writing;
  }

  private changed(): void {
    const list = this.list();
    this.onChange(list);
    // Writes run one after another, so the file always ends up with the latest list.
    this.writing = this.writing.then(() => this.write(list)).catch(warnIfFailed('saving edits'));
  }

  private async write(list: Edit[]): Promise<void> {
    if (!this.root) return;
    const file = canvasFile(this.root, 'edits.json');
    if (!list.length) return removeOwnFile(this.root, file);
    await writeOwnFile(this.root, file, `${JSON.stringify({ note: FILE_NOTE, edits: list }, null, 2)}\n`);
    await keepLocalFilesOutOfGit(this.root);
  }
}

const ANYONE: Actor = { kind: 'person', name: 'You' };

const NOT_SENT_THIS_TIME = 'Sent before the canvas last started. Send it again if you still want it.';

/**
 * An edit as a saved file has it. Sending is what tells Claude to go ahead, and the file can come with a clone, so what
 * was waiting doesn't go to Claude until someone here sends it again.
 */
function fromLastTime(e: Edit): Edit {
  const known = EDIT_STATUSES.includes(e.status) && e.status !== 'pending';
  return known ? e : { ...e, status: 'failed', reason: NOT_SENT_THIS_TIME };
}

/** Edits from untrusted JSON (the shell's POST body), keeping only well-formed ones. */
export function parseEdits(data: unknown): Edit[] {
  const list = isObject(data) ? data.edits : null;
  if (!Array.isArray(list)) return [];
  return list.filter(isEdit).slice(0, 500).map(cleaned);
}

/** An edit as it is kept: a thread link only when it reads as a thread id, and only well-formed rejected versions. */
function cleaned(e: Edit): Edit {
  const { thread, rejected, sentAt: _, ...rest } = withCleanReach(e);
  const kept = cleanRejected(rejected);
  return {
    ...rest,
    ...(thread !== undefined && isId(thread) && { thread }),
    ...(kept && { rejected: kept }),
    ...(typeof e.sentAt === 'number' && { sentAt: e.sentAt }),
  };
}

/**
 * Whether every sent edit linked to `thread` is verified (and there is at least
 * one): the thread's request is in the source, checked.
 */
export function threadVerified(edits: Edit[], thread: string): boolean {
  const linked = edits.filter((e) => e.thread === thread);
  return linked.length > 0 && linked.every((e) => e.status === 'verified');
}
