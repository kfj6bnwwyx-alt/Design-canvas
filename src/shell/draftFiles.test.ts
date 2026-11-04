import { describe, expect, it, vi } from 'vitest';
import { type DraftRestore, restoreDrafts } from './draftFiles.ts';

const restore = (over: Partial<DraftRestore>) => {
  const write = vi.fn(async () => true);
  const reload = vi.fn();
  const run = restoreDrafts({
    to: { a: 'old' },
    from: { a: 'new' },
    originals: new Map(),
    read: async () => 'new',
    write,
    reload,
    ...over,
  });
  return { run, write, reload };
};

describe('restoreDrafts', () => {
  it('writes the text back and shows it', async () => {
    const { run, write, reload } = restore({});
    await run;
    expect(write).toHaveBeenCalledWith('a', 'old');
    expect(reload).toHaveBeenCalledWith('/__canvas-draft/a');
  });

  it('goes back to the original when the snapshot has no text for it', async () => {
    const { run, write } = restore({ to: {}, originals: new Map([['a', 'first']]) });
    await run;
    expect(write).toHaveBeenCalledWith('a', 'first');
  });

  it('leaves a file changed since by something else', async () => {
    const { run, write } = restore({ read: async () => 'from Claude' });
    await run;
    expect(write).not.toHaveBeenCalled();
  });

  it('says so when the file refuses the write', async () => {
    const { run, reload } = restore({ write: async () => false });
    await expect(run).rejects.toThrow(/undo the text in a/);
    expect(reload).not.toHaveBeenCalled();
  });

  it('says so when the file is gone, or the server is', async () => {
    await expect(restore({ read: async () => null }).run).rejects.toThrow(/in a/);
    await expect(restore({ read: () => Promise.reject(new Error('down')) }).run).rejects.toThrow(/in a/);
  });

  it('still tries the rest after one fails, and names only the failure', async () => {
    const write = vi.fn(async (slug: string) => slug !== 'a');
    const reload = vi.fn();
    const run = restoreDrafts({
      to: { a: 'old', b: 'old' },
      from: { a: 'new', b: 'new' },
      originals: new Map(),
      read: async () => 'new',
      write,
      reload,
    });
    await expect(run).rejects.toThrow('in a:');
    expect(reload).toHaveBeenCalledExactlyOnceWith('/__canvas-draft/b');
  });
});
