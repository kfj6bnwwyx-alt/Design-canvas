import {
  type AskedClaude,
  awaitingClaude,
  isOnlyToLook,
  MAX_THREADS,
  parseAsked,
  type Thread,
} from '../../src/shared/comment.ts';
import { isObject } from '../../src/shared/guards.ts';
import { isId } from '../../src/shared/ids.ts';
import { canvasFile, keepLocalFilesOutOfGit, readOwnFile, removeOwnFile, writeOwnFile } from '../ownFile.ts';

const ASKED_VERSION = 1;

/** Who asked Claude about each thread that's still waiting, by thread id. */
export type AskedMap = Map<string, AskedClaude>;

/** The threads still waiting for Claude, with who asked: what a restart should remember. */
export function waitingAsks(threads: Iterable<Thread>): AskedMap {
  const out: AskedMap = new Map();
  for (const t of threads) if (t.askedClaude && awaitingClaude(t)) out.set(t.id, t.askedClaude);
  return out;
}

/**
 * A thread as a canvas that has just started takes it up. One that was only to be looked at waited for a run of the last
 * one's, which nobody else may do for it (`waitsToBeLookedAt`), so it isn't asked any more, and says *Ask Claude* again.
 */
export function stillAsked(t: Thread): Thread {
  if (!isOnlyToLook(t)) return t;
  const { askedClaude: _, ...rest } = t;
  return rest;
}

/** The file's text for these asks; no text when nobody is waiting. */
export function formatAsked(asked: AskedMap): string | null {
  if (!asked.size) return null;
  const entries = [...asked.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${JSON.stringify({ version: ASKED_VERSION, asked: Object.fromEntries(entries) }, null, 2)}\n`;
}

/** The asks in the file's text. Anything that isn't ours or isn't well formed gives none; a bad entry is skipped. */
export function parseAskedFile(text: string): AskedMap {
  const out: AskedMap = new Map();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return out;
  }
  if (!isObject(data) || data.version !== ASKED_VERSION || !isObject(data.asked)) return out;
  for (const [id, v] of Object.entries(data.asked)) {
    const asked = parseAsked(v);
    if (asked && isId(id)) out.set(id, asked);
    if (out.size === MAX_THREADS) break;
  }
  return out;
}

/**
 * `.canvas/asked.json`: who asked Claude about each waiting thread. It stays out of git, since a clone's file would
 * hand Claude work nobody here asked for. With no project folder there is no file.
 */
export class AskedFile {
  private lastText: string | null = null;

  constructor(private readonly root: string | null) {}

  /** What the file holds; none when it's missing or can't be read. */
  async load(): Promise<AskedMap> {
    if (!this.root) return new Map();
    try {
      this.lastText = await readOwnFile(this.root, this.path());
    } catch {
      this.lastText = null;
    }
    return this.lastText === null ? new Map() : parseAskedFile(this.lastText);
  }

  /** Make the file say exactly these asks, writing only when it would change. */
  async save(asked: AskedMap): Promise<void> {
    if (!this.root) return;
    const text = formatAsked(asked);
    if (text === this.lastText) return;
    if (text === null) await removeOwnFile(this.root, this.path());
    else {
      await keepLocalFilesOutOfGit(this.root);
      await writeOwnFile(this.root, this.path(), text);
    }
    this.lastText = text;
  }

  private path(): string {
    return canvasFile(this.root ?? '', 'asked.json');
  }
}
