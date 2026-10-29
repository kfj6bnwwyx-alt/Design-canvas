import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ActivityEvent, ActivityKind, Actor } from '../src/shared/activity.ts';
import type { Edit } from '../src/shared/edit.ts';

const KEEP = 500;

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
    const text = await fs.readFile(this.file(), 'utf8').catch(() => '');
    const lines = text.split('\n').filter(Boolean).slice(-KEEP);
    this.events = lines.flatMap((l) => {
      try {
        return [JSON.parse(l) as ActivityEvent];
      } catch {
        return [];
      }
    });
  }

  record(event: ActivityKind, edit: Edit, who: Actor, detail?: string): void {
    const e: ActivityEvent = {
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
    };
    this.events.push(e);
    if (this.events.length > KEEP) this.events = this.events.slice(-KEEP);
    this.onEvent(e);
    if (this.root) {
      const line = `${JSON.stringify(e)}\n`;
      this.writing = this.writing
        .then(async () => {
          await fs.mkdir(path.dirname(this.file()), { recursive: true });
          await fs.appendFile(this.file(), line);
        })
        .catch(() => {});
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
