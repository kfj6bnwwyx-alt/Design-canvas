import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ActivityEvent, Actor, CommentActivity, EditActivity } from '../src/shared/activity.ts';
import type { Thread } from '../src/shared/comment.ts';
import type { Edit } from '../src/shared/edit.ts';
import { appendOwnFile } from './ownFile.ts';
import { warnIfFailed } from './warn.ts';

const KEEP = 500;
/** On start, only the tail is read; past this size the file is rotated to activity.old.jsonl. */
const TAIL_BYTES = 512 * 1024;
const ROTATE_AT = 5 * 1024 * 1024;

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
    const text = await readTail(this.file(), TAIL_BYTES);
    const size = (await fs.stat(this.file()).catch(() => null))?.size ?? 0;
    if (size > ROTATE_AT) await fs.rename(this.file(), this.file().replace(/\.jsonl$/, '.old.jsonl')).catch(() => {});
    // The first line of a tail is usually cut short: JSON.parse skips it below.
    const lines = text.split('\n').filter(Boolean).slice(-KEEP);
    this.events = lines.flatMap((l) => {
      try {
        return [JSON.parse(l) as ActivityEvent];
      } catch {
        return [];
      }
    });
  }

  record(event: EditActivity, edit: Edit, who: Actor, detail?: string): void {
    this.add({
      at: new Date().toISOString(),
      who,
      event,
      edit: edit.id,
      page: edit.element.page,
      selector: edit.element.selector,
      text: edit.element.text,
      ...(edit.variant && { variant: edit.variant }),
      changes: edit.changes.map((c) => `${c.prop} ${c.from} → ${c.to}`).join('; '),
      ...(detail && { detail }),
    });
  }

  /** A comment thread's event; `body` is the message posted, when there is one. */
  recordThread(event: CommentActivity, thread: Thread, who: Actor, body?: string): void {
    const a = thread.anchor;
    this.add({
      at: new Date().toISOString(),
      who,
      event,
      thread: thread.id,
      page: a.kind === 'canvas' ? '' : a.page,
      selector: a.kind === 'element' ? a.selector : '',
      text: a.kind === 'element' ? a.text : '',
      changes: '',
      ...(body && { detail: body.length > 280 ? `${body.slice(0, 279)}…` : body }),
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
    const on = (p: string) => p.split('#')[0];
    const list = page ? this.events.filter((e) => on(e.page) === on(page)) : this.events;
    return list.slice(-limit);
  }

  /** Resolves once every recorded event is on disk (for tests). */
  flushed(): Promise<void> {
    return this.writing;
  }

  private file(): string {
    return path.join(this.root ?? '', '.canvas', 'activity.jsonl');
  }
}

/** The last `bytes` of a file as text ('' when it doesn't exist). */
async function readTail(file: string, bytes: number): Promise<string> {
  const handle = await fs.open(file, 'r').catch(() => null);
  if (!handle) return '';
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, bytes);
    const buf = Buffer.alloc(length);
    await handle.read(buf, 0, length, size - length);
    return buf.toString('utf8');
  } finally {
    await handle.close();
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
