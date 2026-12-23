/** More to say in one of the canvas's notices while Codex is the agent that runs from the board. */
export interface CodexNote {
  /** The notice it goes on the end of, as `CanvasConfig.notices` has it. */
  after: string;
  add: string;
}

/** The notices as they read with `agent` chosen. */
export function withCodexNote(notices: string[], note: CodexNote | null, agent: string): string[] {
  if (!note || agent !== 'codex') return notices;
  return notices.map((n) => (n === note.after ? `${n} ${note.add}` : n));
}

/** The note as the server sent it, or null for anything else. */
export function readCodexNote(v: unknown): CodexNote | null {
  const note = v as Partial<CodexNote> | null | undefined;
  return typeof note?.after === 'string' && typeof note.add === 'string' ? { after: note.after, add: note.add } : null;
}
