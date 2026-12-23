import { afterEach, describe, expect, it, vi } from 'vitest';
import { boardClipboard, type Clip } from './boardClipboard.ts';
import { clipHtml, clipPayload, OTHER_PROJECT } from './clipTransfer.ts';
import { menuCopy, menuPaste, readSystemClip, writeSystemClip } from './systemClipboard.ts';

const note: Clip = {
  kind: 'note',
  note: { id: 'n1', x: 0, y: 0, runs: [{ text: 'hello' }] } as never,
  height: 80,
};
const HTML = 'text/html';

function fakeClipboard(held: string | null, failRead = false) {
  const written: Record<string, Blob>[] = [];
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(public data: Record<string, Blob>) {}
    },
  );
  vi.stubGlobal('navigator', {
    clipboard: {
      write: async (items: { data: Record<string, Blob> }[]) => {
        for (const i of items) written.push(i.data);
      },
      read: async () => {
        if (failRead) throw new DOMException('no', 'NotAllowedError');
        return held === null ? [] : [{ types: [HTML], getType: async () => new Blob([clipHtml(held, 'words')]) }];
      },
    },
  });
  return written;
}

const parts = (over: Partial<Parameters<typeof menuPaste>[0]> = {}) => ({
  copy: vi.fn(),
  paste: vi.fn(),
  project: () => 'p1',
  tell: vi.fn(),
  ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
  boardClipboard.set(null);
});

describe('the menu and the system clipboard', () => {
  it('writes our format beside plain text', async () => {
    const written = fakeClipboard(null);
    expect(await writeSystemClip(note, 'p1')).toBe(true);
    expect(Object.keys(written[0] ?? {})).toEqual(['text/plain', HTML]);
  });

  it('says nothing when the browser refuses the write or has no clipboard', async () => {
    vi.stubGlobal('navigator', {});
    expect(await writeSystemClip(note, 'p1')).toBe(false);
  });

  it('reads what another tab left, and nothing when the read is refused', async () => {
    fakeClipboard(clipPayload(note, 'p1').json);
    expect(await readSystemClip('p1')).toMatchObject({ clip: { kind: 'note' } });
    fakeClipboard(null, true);
    expect(await readSystemClip('p1')).toBeNull();
  });

  it('pastes what the clipboard holds, in a tab that copied nothing', async () => {
    fakeClipboard(clipPayload(note, 'p1').json);
    const p = parts();
    await menuPaste(p, { x: 1, y: 2 });
    expect(boardClipboard.get()?.kind).toBe('note');
    expect(p.paste).toHaveBeenCalledWith({ x: 1, y: 2 });
  });

  it('falls back to this tab’s memory with no line when the read is refused', async () => {
    fakeClipboard(null, true);
    boardClipboard.set(note);
    const p = parts();
    await menuPaste(p);
    expect(p.paste).toHaveBeenCalled();
    expect(p.tell).not.toHaveBeenCalled();
  });

  it('says nothing is copied when neither has anything', async () => {
    fakeClipboard(null);
    const p = parts();
    await menuPaste(p);
    expect(p.paste).not.toHaveBeenCalled();
    expect(p.tell).toHaveBeenCalledWith('Nothing is copied');
  });

  it('refuses a screen from another project with the line', async () => {
    const frame: Clip = {
      kind: 'frame',
      frame: { id: 'f1', path: '/x', device: 'Laptop', x: 0, y: 0 } as never,
      size: { width: 100, height: 100 },
    };
    fakeClipboard(clipPayload(frame, 'other').json);
    const p = parts();
    await menuPaste(p);
    expect(p.tell).toHaveBeenCalledWith(OTHER_PROJECT);
    expect(p.paste).not.toHaveBeenCalled();
  });

  it('pastes the copy a refused write left only in the tab, not the older one on the clipboard', async () => {
    fakeClipboard(clipPayload(note, 'p1', Date.now() - 1000).json);
    navigator.clipboard.write = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    const newer: Clip = { kind: 'heading', heading: { id: 'h1', x: 0, y: 0, text: 'Newer' } as never };
    const p = parts({ copy: vi.fn(() => boardClipboard.set(newer)) });
    menuCopy(p, { kind: 'heading', id: 'h1' });
    await vi.waitFor(() => expect(boardClipboard.outdates(Date.now() - 500)).toBe(true));
    await menuPaste(p);
    expect(boardClipboard.get()).toBe(newer);
    expect(p.paste).toHaveBeenCalled();

    // A copy made after it, in another tab, is what pastes again.
    fakeClipboard(clipPayload(note, 'p1', Date.now() + 1000).json);
    await menuPaste(p);
    expect(boardClipboard.get()?.kind).toBe('note');
  });

  it('copies into the tab first, then the system clipboard', async () => {
    const written = fakeClipboard(null);
    const p = parts({
      copy: vi.fn(() => boardClipboard.set(note)),
    });
    menuCopy(p, { kind: 'note', id: 'n1' });
    expect(p.copy).toHaveBeenCalled();
    await vi.waitFor(() => expect(written.length).toBe(1));
  });
});
