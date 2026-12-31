import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import {
  type ActivityEvent,
  type Actor,
  type CommentActivity,
  type EditActivity,
  parseActivity,
  type ScreenActivity,
} from '../src/shared/activity.ts';
import { cameFromIssue, pageOf, type Thread } from '../src/shared/comment.ts';
import type { Edit } from '../src/shared/edit.ts';
import { samePage } from '../src/shared/paths.ts';
import { seenText } from './comments/outside.ts';
import { appendOwnFile, canvasFile, readOwnTail } from './ownFile.ts';
import { warnIfFailed } from './warn.ts';

/** An element's selector or text, for the log. An issue's says what its author wrote, and Claude reads the log. */
const placeText = (text: string, thread: Thread, max: number): string =>
  cameFromIssue(thread) ? seenText(text, max) : text;

/** What the activity log calls a token edit: the token, and the theme whose declaration it changes. */
const tokenLabel = (token: NonNullable<Edit['token']>): string =>
  token.selector ? `${token.name} in ${token.selector}` : token.name;

const KEEP = 500;
/** On start, only the tail is read; past this size the file is rotated to activity.old.jsonl. */
const TAIL_BYTES = 512 * 1024;
const ROTATE_AT = 5 * 1024 * 1024;

function activityLine(line: string): ActivityEvent | null {
  try {
    return parseActivity(JSON.parse(line));
  } catch {
    return null;
  }
}

/**
 * The activity log: appended to `.canvas/activity.jsonl` in the project (one
 * event per line, so it diffs and merges well when committed), with the
 * latest few hundred kept in memory for the API and MCP.
 */
export class ActivityLog {
  private events: ActivityEvent[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly root: string | null,
    private readonly onEvent: (e: ActivityEvent) => void = () => {},
  ) {}

  /** Pick up the latest events an earlier run wrote. */
  async load(): Promise<void> {
    if (!this.root) return;
    const { text, size } = await readOwnTail(this.root, this.file(), TAIL_BYTES);
    if (size > ROTATE_AT) await fs.rename(this.file(), this.file().replace(/\.jsonl$/, '.old.jsonl')).catch(() => {});
    // The first line of a tail is usually cut short, and any of them could be anything: only events get through.
    this.events = text
      .split('\n')
      .filter(Boolean)
      .slice(-KEEP)
      .map(activityLine)
      .filter((e): e is ActivityEvent => !!e);
  }

  record(event: EditActivity, edit: Edit, who: Actor, detail?: string): void {
    this.add({
      at: new Date().toISOString(),
      who,
      event,
      edit: edit.id,
      page: edit.element?.page ?? '',
      selector: edit.element?.selector ?? '',
      text: edit.element ? edit.element.text : tokenLabel(edit.token),
      ...(edit.variant && { variant: edit.variant }),
      changes: edit.changes.map((c) => `${c.prop} ${c.from} → ${c.to}`).join('; '),
      ...(detail && { detail }),
    });
  }

  /** A comment thread's event; `body` is the message posted, when there is one, and `agent` who was asked, by name. */
  recordThread(event: CommentActivity, thread: Thread, who: Actor, body?: string, agent?: string): void {
    const a = thread.anchor;
    this.add({
      at: new Date().toISOString(),
      who,
      event,
      thread: thread.id,
      page: pageOf(a) ?? '',
      ...(a.kind === 'doc' && { doc: a.slug }),
      selector: a.kind === 'element' ? placeText(a.selector, thread, 300) : '',
      text: a.kind === 'element' ? placeText(a.text, thread, 40) : '',
      changes: '',
      ...(agent && (event === 'asked' || event === 'unasked') && { agent }),
      ...(body && { detail: body.length > 280 ? `${body.slice(0, 279)}…` : body }),
    });
  }

  /** A screen marked ready for dev, or taken off it, with the screen's name in `text`. */
  recordScreen(event: ScreenActivity, screen: { id: string; name: string; page: string }, who: Actor): void {
    this.add({
      at: new Date().toISOString(),
      who,
      event,
      screen: screen.id,
      page: screen.page,
      selector: '',
      text: screen.name,
      changes: '',
    });
  }

  private add(e: ActivityEvent): void {
    this.events.push(e);
    if (this.events.length > KEEP) this.events = this.events.slice(-KEEP);
    this.onEvent(e);
    if (this.root) {
      const line = `${JSON.stringify(e)}\n`;
      this.writing = this.writing
        .then(() => appendOwnFile(this.root as string, this.file(), line))
        .catch(warnIfFailed('saving activity'));
    }
  }

  /** The latest events, newest last; only those on `page` (ignoring #hash) when given. */
  recent(limit = 100, page?: string): ActivityEvent[] {
    const list = page ? this.events.filter((e) => samePage(e.page, page)) : this.events;
    return list.slice(-limit);
  }

  /** Resolves once every recorded event is on disk (for tests). */
  flushed(): Promise<void> {
    return this.writing;
  }

  private file(): string {
    return canvasFile(this.root ?? '', 'activity.jsonl');
  }
}

/** The person using the canvas: the project's git user name, else the OS user. */
export async function localPerson(root: string | null): Promise<Actor> {
  const name = await new Promise<string>((resolve) => {
    execFile('git', ['config', 'user.name'], { cwd: root ?? process.cwd(), timeout: 2000 }, (err, out) =>
      resolve(err ? '' : out.trim()),
    );
  });
  return { kind: 'person', name: name || os.userInfo().username || 'You' };
}

export const CLAUDE: Actor = { kind: 'claude', name: 'Claude' };
export const CANVAS: Actor = { kind: 'canvas', name: 'Canvas' };
