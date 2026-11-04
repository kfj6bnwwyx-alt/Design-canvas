import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Turn } from '../../src/shared/claude.ts';
import { ConversationFile } from './conversation.ts';

let root: string;
const file = () => path.join(root, '.canvas', 'claude.json');
const turn = (id: string, status: Turn['status'] = 'done'): Turn => ({ id, prompt: id, status, parts: [] });

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-conversation-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('ConversationFile', () => {
  it('starts empty with nothing saved', async () => {
    expect(await new ConversationFile(root).load()).toEqual({ conversation: { turns: [] }, notice: null });
  });

  it('brings back what was saved, with anything unfinished stopped', async () => {
    const saved = new ConversationFile(root);
    await saved.save({ sessionId: 's1', turns: [turn('a'), turn('b', 'running'), turn('c', 'queued')] });
    const { conversation } = await new ConversationFile(root).load();
    expect(conversation.sessionId).toBe('s1');
    expect(conversation.turns.map((t) => t.status)).toEqual(['done', 'stopped', 'stopped']);
  });

  it('keeps the last of several saves made at once, and leaves no temporary file', async () => {
    const saved = new ConversationFile(root);
    await Promise.all(Array.from({ length: 20 }, (_, i) => saved.save({ turns: [turn(`t${i}`)] })));
    const { conversation } = await new ConversationFile(root).load();
    expect(conversation.turns[0].id).toBe('t19');
    expect(await fs.readdir(path.dirname(file()))).toEqual(['claude.json']);
  });

  it("sets aside a file it can't read and says so, rather than overwriting it", async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), '{ not json');
    const { conversation, notice } = await new ConversationFile(root).load();
    expect(conversation.turns).toEqual([]);
    expect(notice).toContain("couldn't be read");
    expect(await fs.readFile(`${file()}.unreadable`, 'utf8')).toBe('{ not json');
  });

  it('leaves out whatever in the file is not a turn', async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(
      file(),
      JSON.stringify({ turns: [turn('good'), { id: 1 }, null, { id: 'x', prompt: 'y', status: 'odd' }] }),
    );
    const { conversation } = await new ConversationFile(root).load();
    expect(conversation.turns.map((t) => t.id)).toEqual(['good']);
  });
});
