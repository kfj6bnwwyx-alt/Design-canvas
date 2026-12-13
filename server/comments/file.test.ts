import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import { CommentsFile } from './file.ts';

const thread = (id: string): Thread => ({
  id,
  anchor: { kind: 'element', page: '/', selector: '.a', text: 't', html: '<b></b>', offset: { x: 0.5, y: 0.5 } },
  resolved: false,
  createdAt: '2026-01-01T00:00:00Z',
  messages: [{ id: 'm1', author: { kind: 'person', name: 'Ana' }, body: 'hello', createdAt: '2026-01-01T00:00:00Z' }],
});

describe('CommentsFile', () => {
  let root: string;
  let file: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'comments-'));
    file = path.join(root, '.canvas', 'comments.json');
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true }));
  const putRaw = async (text: string) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };

  it('has no threads and writes nothing without a project folder', async () => {
    const none = new CommentsFile(null);
    expect(await none.changes()).toBe('unchanged');
    await none.write([thread('t_1')]);
    expect(await none.changes()).toBe('unchanged');
  });

  it('reads what it wrote, then reports no change until the file differs', async () => {
    const f = new CommentsFile(root);
    // No file, and none seen before: nothing to report.
    expect(await f.changes()).toBe('unchanged');
    await f.write([thread('t_1')]);
    expect(await f.changes()).toBe('unchanged');
    const other = new CommentsFile(root);
    expect(await other.changes()).toMatchObject([{ id: 't_1' }]);
  });

  it('removes the file when the last thread goes', async () => {
    const f = new CommentsFile(root);
    await f.write([thread('t_1')]);
    await f.write([]);
    await expect(fs.stat(file)).rejects.toThrow();
    expect(await f.changes()).toBe('unchanged');
  });

  it('calls a file that is not ours unreadable, and leaves it untouched', async () => {
    await putRaw('{"version": 9, "threads": {}}');
    const f = new CommentsFile(root);
    expect(await f.changes()).toBe('unreadable');
    expect(await fs.readFile(file, 'utf8')).toBe('{"version": 9, "threads": {}}');
  });

  it('calls a file over the size limit unreadable rather than empty', async () => {
    await putRaw(' '.repeat(32 * 1024 * 1024 + 1));
    expect(await new CommentsFile(root).changes()).toBe('unreadable');
  });

  it('reports the file gone as no threads once it had been seen', async () => {
    const f = new CommentsFile(root);
    await f.write([thread('t_1')]);
    await fs.rm(file);
    expect(await f.changes()).toEqual([]);
  });

  it('keeps a copy of a file when some of its threads could not be read', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const good = thread('t_1');
    await putRaw(JSON.stringify({ version: 1, threads: { t_1: good, t_2: { id: 't_2' } } }));
    const threads = await new CommentsFile(root).changes();
    expect(threads).toMatchObject([{ id: 't_1' }]);
    expect(await fs.readFile(`${file}.damaged`, 'utf8')).toContain('"t_2"');
    quiet.mockRestore();
  });

  it('drops a thread whose key and id disagree, and an asked-Claude flag from the file', async () => {
    const asked = { ...thread('t_1'), askedClaude: true };
    await putRaw(JSON.stringify({ version: 1, threads: { t_1: asked, wrong: thread('t_3') } }));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const threads = await new CommentsFile(root).changes();
    quiet.mockRestore();
    expect(threads).toHaveLength(1);
    expect(threads).not.toContainEqual(expect.objectContaining({ askedClaude: true }));
  });
});
