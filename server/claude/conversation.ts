import fs from 'node:fs/promises';
import path from 'node:path';
import { parseTurns, type Turn } from '../../src/shared/claude.ts';
import { readOwnFile, writeOwnFile } from '../ownFile.ts';

export interface Conversation {
  sessionId?: string;
  turns: Turn[];
}

const isUnfinished = (t: Turn) => t.status === 'running' || t.status === 'queued';

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A saved id goes on Claude's command line, and the file can come with a clone: only something shaped like an id will do. */
const isSessionId = (v: unknown): v is string => typeof v === 'string' && SESSION_ID.test(v);

/** The conversation in `.canvas/claude.json`. Writes run in order, each replacing the file whole. */
export class ConversationFile {
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  private get file() {
    return path.join(this.root, '.canvas', 'claude.json');
  }

  /** What's saved, and a note if there was something that couldn't be read, which is kept beside it rather than lost. */
  async load(): Promise<{ conversation: Conversation; notice: string | null }> {
    const text = await readOwnFile(this.root, this.file);
    if (text === null) return { conversation: { turns: [] }, notice: null };
    try {
      const saved = JSON.parse(text) as { sessionId?: unknown; turns?: unknown };
      return {
        conversation: {
          ...(isSessionId(saved.sessionId) && { sessionId: saved.sessionId }),
          // A run can't outlive the canvas: anything unfinished stopped with it.
          turns: parseTurns(saved.turns).map((t) => (isUnfinished(t) ? { ...t, status: 'stopped' as const } : t)),
        },
        notice: null,
      };
    } catch {
      return { conversation: { turns: [] }, notice: await this.setAside() };
    }
  }

  /** The rest of `.canvas/` is shared through git; what someone said to Claude isn't. */
  private async keepOutOfGit(): Promise<void> {
    const file = path.join(path.dirname(this.file), '.gitignore');
    if ((await readOwnFile(this.root, file)) === null) await writeOwnFile(this.root, file, 'claude.json*\n');
  }

  private async setAside(): Promise<string> {
    const kept = `${this.file}.unreadable`;
    await fs.rename(this.file, kept);
    return `The saved conversation couldn't be read, so this is a new one. The old file is ${path.relative(this.root, kept)}.`;
  }

  save({ sessionId, turns }: Conversation): Promise<void> {
    const text = `${JSON.stringify({ sessionId, turns }, null, 2)}\n`;
    const done = this.writing.then(async () => {
      await writeOwnFile(this.root, this.file, text);
      await this.keepOutOfGit();
    });
    this.writing = done.catch(() => {});
    return done;
  }
}
