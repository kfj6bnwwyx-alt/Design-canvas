import fs from 'node:fs/promises';
import path from 'node:path';
import { parseTurns, type Turn } from '../../src/shared/claude.ts';

export interface Conversation {
  sessionId?: string;
  turns: Turn[];
}

const isUnfinished = (t: Turn) => t.status === 'running' || t.status === 'queued';

/** The conversation in `.canvas/claude.json`. Writes run in order, each replacing the file whole. */
export class ConversationFile {
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  private get file() {
    return path.join(this.root, '.canvas', 'claude.json');
  }

  /** What's saved, and a note if there was something that couldn't be read, which is kept beside it rather than lost. */
  async load(): Promise<{ conversation: Conversation; notice: string | null }> {
    const text = await fs.readFile(this.file, 'utf8').catch(() => null);
    if (text === null) return { conversation: { turns: [] }, notice: null };
    try {
      const saved = JSON.parse(text) as { sessionId?: unknown; turns?: unknown };
      return {
        conversation: {
          ...(typeof saved.sessionId === 'string' && { sessionId: saved.sessionId }),
          // A run can't outlive the canvas: anything unfinished stopped with it.
          turns: parseTurns(saved.turns).map((t) => (isUnfinished(t) ? { ...t, status: 'stopped' as const } : t)),
        },
        notice: null,
      };
    } catch {
      return { conversation: { turns: [] }, notice: await this.setAside() };
    }
  }

  private async setAside(): Promise<string> {
    const kept = `${this.file}.unreadable`;
    await fs.rename(this.file, kept);
    return `The saved conversation couldn't be read, so this is a new one. The old file is ${path.relative(this.root, kept)}.`;
  }

  save({ sessionId, turns }: Conversation): Promise<void> {
    const text = `${JSON.stringify({ sessionId, turns }, null, 2)}\n`;
    const done = this.writing.then(() => this.write(text));
    this.writing = done.catch(() => {});
    return done;
  }

  private async write(text: string): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, text);
    await fs.rename(tmp, this.file);
  }
}
