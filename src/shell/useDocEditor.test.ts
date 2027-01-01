// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocInfo } from '../shared/docs.ts';
import { followRename } from './docRenaming.ts';
import { forgetTyping, keptTyping, letGoOfTyping } from './docTyping.ts';
import { heldDoc, holdDoc, setHeldDocsProject } from './heldDocs.ts';
import { renderHook } from './testRender.ts';
import { useDocEditor } from './useDocEditor.ts';

const info = (text: string): DocInfo => ({ slug: 'brief', title: '', about: [], text, updatedAt: '' });

function setup(start: string) {
  const save = vi.fn(async (slug: string, text: string, _keepalive?: boolean) => ({ ...info(text), slug }));
  let current: DocInfo | undefined = info(start);
  const view = renderHook(() => useDocEditor('brief', current, save));
  const serverSays = (text: string) => {
    current = info(text);
    view.rerender();
  };
  return { ...view, save, serverSays };
}

const settle = () => act(async () => {});
/** Past the pause typing is saved after, and the write answered. */
const pause = async () => {
  act(() => {
    vi.advanceTimersByTime(700);
  });
  await settle();
};
beforeEach(() => forgetTyping());

describe('useDocEditor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHeldDocsProject('aaaa');
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('saves typing after a pause, once', async () => {
    const { result, save } = setup('Hello');
    act(() => result.current.setBody('Hello there'));
    expect(result.current.state).toBe('unsaved');
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('brief', 'Hello there', false);
    expect(result.current.state).toBe('saved');
  });

  it('writes what is typed on closing, as an ordinary write: the page is staying', () => {
    const { result, save, unmount } = setup('Hello');
    act(() => result.current.setBody('Bye'));
    unmount();
    expect(save).toHaveBeenCalledWith('brief', 'Bye', false);
  });

  it('writes what is typed as the page goes, kept alive when it is small enough', () => {
    const { result, save } = setup('Hello');
    act(() => result.current.setBody('Bye'));
    window.dispatchEvent(new Event('pagehide'));
    expect(save).toHaveBeenCalledWith('brief', 'Bye', true);
    expect(heldDoc('brief')).toBeNull();
  });

  it('holds typing too large to outlive the page in browser storage, and offers it on the next open', async () => {
    const big = 'x'.repeat(70_000);
    const first = setup('Hello');
    act(() => first.result.current.setBody(big));
    window.dispatchEvent(new Event('pagehide'));
    expect(first.save).toHaveBeenCalledWith('brief', big, false);
    expect(heldDoc('brief')).toEqual({ text: big, base: 'Hello' });
    first.unmount();
    forgetTyping(); // the page has gone

    // The write didn't land: the next editor starts from what was held, and saves it over the file it was typed on.
    const again = setup('Hello');
    expect(again.result.current.draft?.body).toBe(big);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(again.save).toHaveBeenCalledWith('brief', big, false);
    expect(heldDoc('brief')).toBeNull();
  });

  it('offers held typing as a choice when the file changed since', () => {
    holdDoc('brief', { text: 'Mine', base: 'Old' });
    const { result } = setup('Theirs');
    expect(result.current.draft?.body).toBe('Mine');
    expect(result.current.draft?.elsewhere).toBe('Theirs');
    act(() => result.current.loadTheirs());
    expect(heldDoc('brief')).toBeNull();
  });

  it('stops writing a document renamed or removed elsewhere, keeps the typing, and saves it as a new one', async () => {
    const save = vi.fn(async (_slug: string, _text: string, _keepalive?: boolean) => 'gone' as const);
    const rename = vi.fn(async (_slug: string, _title: string, _asNew?: string) => 'brief-2' as string | null);
    const { result } = renderHook(() => useDocEditor('brief', info('Hello'), save, rename));
    act(() => result.current.setBody('Mine'));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(result.current.state).toBe('gone');
    expect(result.current.draft?.body).toBe('Mine');
    act(() => result.current.setBody('Mine, more'));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);

    act(() => result.current.saveAsNew());
    await settle();
    expect(rename).toHaveBeenCalledWith('brief', 'Untitled', 'Mine, more');
    expect(result.current.state).toBe('saved');
  });

  it('follows its card to the new name of a file renamed elsewhere, keeping and writing the typing there', async () => {
    let slug = 'brief';
    const save = vi.fn(async (s: string, text: string, _keepalive?: boolean) => ({ ...info(text), slug: s }));
    const view = renderHook(() => useDocEditor(slug, { ...info('Hello'), slug }, save));
    act(() => view.result.current.setBody('Mine'));
    slug = 'plan';
    view.rerender();
    await settle();
    expect(save).toHaveBeenCalledWith('plan', 'Mine', false);
    expect(save).not.toHaveBeenCalledWith('brief', expect.anything(), expect.anything());
    expect(view.result.current.draft?.body).toBe('Mine');
  });

  it('shows a file changed elsewhere when nothing is unsaved', () => {
    const { result, serverSays } = setup('Hello');
    serverSays('From Claude');
    expect(result.current.draft?.body).toBe('From Claude');
  });

  it('keeps typing over a file changed elsewhere, holding the save until the person chooses', async () => {
    const { result, save, serverSays } = setup('Hello');
    act(() => result.current.setBody('Mine'));
    serverSays('Theirs');
    expect(result.current.draft?.body).toBe('Mine');
    expect(result.current.draft?.elsewhere).toBe('Theirs');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(save).not.toHaveBeenCalled();

    act(() => result.current.keepMine());
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(save).toHaveBeenCalledWith('brief', 'Mine', false);
  });

  it('says a change that could not be written is not saved, and offers a file changed elsewhere as a choice', () => {
    const { result, serverSays } = setup('Hello');
    act(() => result.current.setStuck(true));
    expect(result.current.state).toBe('stuck');
    serverSays('Claude wrote this');
    expect(result.current.draft?.body).toBe('Hello');
    expect(result.current.draft?.elsewhere).toBe('Claude wrote this');
  });

  /** The editor's change to `body`, waiting to be written as Markdown (`laterCheck.ts`). */
  function waitWith(result: { current: ReturnType<typeof useDocEditor> }, body: string) {
    act(() =>
      result.current.setWaiting(() => {
        result.current.setWaiting(null);
        result.current.setBody(body);
      }),
    );
  }

  it('counts a change still to be written as Markdown as unsaved, and writes it before saving on closing', () => {
    const { result, save, unmount } = setup('Hello');
    waitWith(result, 'Hello, waiting');
    expect(result.current.state).toBe('unsaved');
    unmount();
    expect(save).toHaveBeenCalledWith('brief', 'Hello, waiting', false);
  });

  it('writes a change that waits before saving as the page goes, on leaving the text, and before it is read', () => {
    const going = setup('Hello');
    waitWith(going.result, 'Going');
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(going.save).toHaveBeenCalledWith('brief', 'Going', true);
    going.unmount();
    forgetTyping();

    const left = setup('Hello');
    waitWith(left.result, 'Left');
    act(() => left.result.current.flush());
    expect(left.save).toHaveBeenCalledWith('brief', 'Left', false);
    left.unmount();
    forgetTyping();

    const read = setup('Hello');
    waitWith(read.result, 'Read');
    act(() => void expect(read.result.current.settle()).toBe('unsaved'));
    expect(read.result.current.draft?.body).toBe('Read');
  });

  it('keeps a change that waits when the file changes elsewhere, and offers the new one', () => {
    const { result, serverSays } = setup('Hello');
    waitWith(result, 'Mine');
    serverSays('Theirs');
    expect(result.current.draft?.body).toBe('Mine');
    expect(result.current.draft?.elsewhere).toBe('Theirs');
  });

  it('says a refused write failed, and tries again on the next change', async () => {
    const { result, save } = setup('Hello');
    save.mockResolvedValueOnce(null as never);
    act(() => result.current.setBody('One'));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(result.current.state).toBe('failed');
    act(() => result.current.setBody('Two'));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(save).toHaveBeenLastCalledWith('brief', 'Two', false);
    expect(result.current.state).toBe('saved');
  });
});

describe('naming the file after the title', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function renaming(start: string) {
    let finish: (name: string | null) => void = () => {};
    const rename = vi.fn(
      (_slug: string, _title: string, _asNew?: string, _typing?: string) =>
        new Promise<string | null>((r) => (finish = r)),
    );
    const save = vi.fn(async (slug: string, text: string, _keepalive?: boolean) => ({ ...info(text), slug }));
    let slug = 'untitled';
    const view = renderHook(() => useDocEditor(slug, { ...info(start), slug }, save, rename));
    const cardFollows = (name: string) => {
      slug = name;
      view.rerender();
    };
    return { ...view, save, rename, finish: (name: string | null) => finish(name), cardFollows };
  }

  it('renames with the typing in one request, and writes later typing under the new name', async () => {
    const { result, save, rename, finish, cardFollows } = renaming('---\ntitle: Untitled\n---\n\n');
    act(() => result.current.setTitle('Pricing brief'));
    act(() => result.current.nameFile());
    // Nothing waits for a write to be answered first: the rename is on its way at once, with the typing in it.
    expect(save).not.toHaveBeenCalled();
    expect(rename).toHaveBeenCalledWith(
      'untitled',
      'Pricing brief',
      undefined,
      expect.stringContaining('title: Pricing brief'),
    );
    expect(result.current.state).toBe('saving');

    // Typing while the rename is under way waits for it.
    act(() => result.current.setBody('Goals'));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(save).not.toHaveBeenCalled();

    finish('pricing-brief');
    cardFollows('pricing-brief');
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenLastCalledWith('pricing-brief', expect.stringContaining('Goals'), false);
    expect(result.current.draft?.body).toBe('Goals');
  });

  it('takes an earlier write that lands after the rename for superseded, not for a file gone', async () => {
    let answerWrite: (r: 'gone') => void = () => {};
    const save = vi.fn(() => new Promise<'gone'>((r) => (answerWrite = r)));
    let finish: (name: string | null) => void = () => {};
    const rename = vi.fn(() => new Promise<string | null>((r) => (finish = r)));
    const { result } = renderHook(() =>
      useDocEditor('untitled', { ...info('---\ntitle: Untitled\n---\n\n'), slug: 'untitled' }, save, rename),
    );
    act(() => result.current.setBody('One'));
    act(() => result.current.flush());
    act(() => result.current.setTitle('Pricing brief'));
    act(() => result.current.nameFile());
    // The earlier write finds the file moved: that isn't the file gone.
    await act(async () => answerWrite('gone'));
    expect(result.current.state).not.toBe('gone');
    await act(async () => finish('pricing-brief'));
    expect(result.current.state).not.toBe('gone');
  });

  it('leaves the file alone while its title is the one it was named from', async () => {
    const { result, rename } = renaming('---\ntitle: Untitled\n---\n\n');
    act(() => result.current.nameFile());
    await settle();
    expect(rename).not.toHaveBeenCalled();
  });
});

describe('typing not saved as its dialog goes, closed or failed', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** The dialog gone with `body` typed, the server refusing it; what's kept is what the next one opens with. */
  async function leftWith(body: string) {
    const first = setup('Hello');
    first.save.mockResolvedValue(null as never);
    act(() => first.result.current.setBody(body));
    await pause();
    first.unmount();
    await settle();
  }

  it('is there when the document is opened again, still unsaved, and is saved then', async () => {
    await leftWith('Mine');
    const { result, save } = setup('Hello');
    expect(result.current.draft?.body).toBe('Mine');
    expect(result.current.state).toBe('failed');
    await pause();
    expect(save).toHaveBeenCalledWith('brief', 'Mine', false);
    expect(result.current.state).toBe('saved');
    expect(keptTyping('brief')).toBeUndefined();
  });

  it('is offered beside the file when that changed meanwhile, and a choice waiting still waits', async () => {
    await leftWith('Mine');
    const second = setup('Theirs');
    expect(second.result.current.draft).toMatchObject({ body: 'Mine', elsewhere: 'Theirs' });
    second.unmount();
    const third = setup('Theirs');
    expect(third.result.current.draft).toMatchObject({ body: 'Mine', elsewhere: 'Theirs' });
    await pause();
    expect(third.save).not.toHaveBeenCalled();
  });

  it('is discarded for good with Load the new version', async () => {
    await leftWith('Mine');
    const second = setup('Theirs');
    act(() => second.result.current.loadTheirs());
    second.unmount();
    expect(keptTyping('brief')).toBeUndefined();
    expect(setup('Theirs').result.current.draft).toMatchObject({ body: 'Theirs', elsewhere: null });
  });

  it('on its way to be saved, goes on in the document opened again, which hears the answer', async () => {
    const typed = setup('Hello');
    act(() => typed.result.current.setBody('Mine'));
    typed.unmount();
    const again = setup('Hello');
    expect(again.result.current.draft?.body).toBe('Mine');
    expect(again.result.current.state).toBe('saving');
    act(() => again.result.current.setBody('Mine and more'));
    await settle();
    expect(again.result.current.draft).toMatchObject({ body: 'Mine and more', base: 'Mine', sent: [] });
    again.serverSays('Mine');
    expect(again.result.current.draft?.elsewhere).toBeNull();
    again.unmount();
    await settle();
    expect(keptTyping('brief')).toBeUndefined();
  });

  it('isn’t kept for a document nothing was typed in, nor a change that couldn’t be written as Markdown', () => {
    setup('Hello').unmount();
    expect(keptTyping('brief')).toBeUndefined();
    const { result, unmount } = setup('Hello');
    act(() => result.current.setStuck(true));
    unmount();
    expect(keptTyping('brief')).toBeUndefined();
  });

  it('goes with a file renamed elsewhere, and keeps a new title', async () => {
    const first = setup('Hello');
    first.save.mockResolvedValue(null as never);
    act(() => first.result.current.setTitle('Plans'));
    await pause();
    first.unmount();
    await settle();
    followRename({ rewriteHistory: () => {}, renameCards: () => {} }, 'brief', 'plan');
    expect(keptTyping('brief')).toBeUndefined();
    const save = vi.fn(async (slug: string, text: string) => ({ ...info(text), slug }));
    const { result } = renderHook(() => useDocEditor('plan', { ...info('Hello'), slug: 'plan' }, save));
    expect(result.current.draft?.title).toBe('Plans');
    await pause();
    expect(save).toHaveBeenCalledWith('plan', expect.stringContaining('title: Plans'), false);
  });

  it('can still be saved as a new document once its file has gone, and goes on if the file is there again', async () => {
    const first = setup('Hello');
    first.save.mockResolvedValue('gone' as never);
    act(() => first.result.current.setBody('Mine'));
    await pause();
    first.unmount();
    const missing = renderHook(() => useDocEditor('brief', undefined, async () => null));
    expect(missing.result.current.state).toBe('gone');
    expect(missing.result.current.draft?.body).toBe('Mine');
    missing.unmount();
    const back = setup('Hello');
    expect(back.result.current.state).toBe('unsaved');
    await pause();
    expect(back.save).toHaveBeenCalledWith('brief', 'Mine', false);
  });

  it('is let go of with its document, but never while a dialog shows it', async () => {
    const open = setup('Hello');
    open.save.mockResolvedValue(null as never);
    act(() => open.result.current.setBody('Mine'));
    letGoOfTyping(() => false);
    expect(open.result.current.draft?.body).toBe('Mine');
    open.unmount();
    letGoOfTyping((slug) => slug === 'brief');
    expect(keptTyping('brief')).toBeDefined();
    letGoOfTyping(() => false);
    // The last write is refused only now: there is nothing to put back.
    await settle();
    expect(keptTyping('brief')).toBeUndefined();
  });
});
