import { type AgentId, isAgentId, isOpenTurn, parseTurns, type Turn, type TurnPart } from '../../src/shared/claude.ts';
import {
  canvasFile,
  isFileError,
  keepLocalFilesOutOfGit,
  readOwnFile,
  setAsideOwnFile,
  writeOwnFile,
} from '../ownFile.ts';
import { plainCommand } from './plainCommand.ts';

interface Conversation {
  /** Whose it is. A file from before there was a choice was Claude's. */
  agent?: AgentId;
  sessionId?: string;
  turns: Turn[];
}

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A saved id goes on Claude's command line, and the file can come with a clone: only something shaped like an id will do. */
const isSessionId = (v: unknown): v is string => typeof v === 'string' && SESSION_ID.test(v);
/** Others go to the agent as data, never on a command line, and not every agent's ids are UUIDs. */
const OTHER_SESSION_ID = /^[\w.-]{1,200}$/;
const validSession = (agent: AgentId, v: unknown): v is string =>
  agent === 'claude' ? isSessionId(v) : typeof v === 'string' && OTHER_SESSION_ID.test(v);

/** A command is offered to copy only where the canvas would make the same one: the file can come with a clone. */
function withOwnCopies(part: TurnPart): TurnPart {
  if (part.kind !== 'refused' || !part.copy || plainCommand(part.text, () => false) === part.text) return part;
  const { copy: _, ...onlyToRead } = part;
  return onlyToRead;
}

/** A saved turn as it is taken up again. A run can't outlive the canvas: anything unfinished stopped with it. */
const takenUp = (turn: Turn): Turn => ({
  ...turn,
  parts: turn.parts.map(withOwnCopies),
  ...(isOpenTurn(turn) && { status: 'stopped' as const }),
});

/** The conversation in `.canvas/claude.json`. Writes run in order, each replacing the file whole. */
export class ConversationFile {
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  private get file() {
    return canvasFile(this.root, 'claude.json');
  }

  /** What's saved, and a note if there was something that couldn't be read, which is kept beside it rather than lost. */
  async load(): Promise<{ conversation: Conversation; notice: string | null }> {
    try {
      const text = await readOwnFile(this.root, this.file);
      if (text === null) return { conversation: { turns: [] }, notice: null };
      const saved = JSON.parse(text) as { agent?: unknown; sessionId?: unknown; turns?: unknown };
      const agent = isAgentId(saved.agent) ? saved.agent : 'claude';
      return {
        conversation: {
          ...(agent !== 'claude' && { agent }),
          ...(validSession(agent, saved.sessionId) && { sessionId: saved.sessionId }),
          turns: parseTurns(saved.turns).map(takenUp),
        },
        notice: null,
      };
    } catch (err) {
      if (isFileError(err)) throw err;
      return { conversation: { turns: [] }, notice: await this.setAside() };
    }
  }

  private async setAside(): Promise<string> {
    const kept = await setAsideOwnFile(this.root, this.file);
    return `The saved conversation couldn't be read, so this is a new one. The old file is ${kept}.`;
  }

  save({ agent, sessionId, turns }: Conversation): Promise<void> {
    const whose = agent && agent !== 'claude' ? { agent } : {};
    const text = `${JSON.stringify({ ...whose, sessionId, turns }, null, 2)}\n`;
    const done = this.writing.then(async () => {
      await writeOwnFile(this.root, this.file, text);
      await keepLocalFilesOutOfGit(this.root);
    });
    this.writing = done.catch(() => {});
    return done;
  }
}
