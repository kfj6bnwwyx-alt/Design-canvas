// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenToShell, waitForShell, waitForWelcome } from './handshake.ts';
import { leaveOut, leavingOut } from './pagePrivate.ts';

const happyDOM = (globalThis as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;

const SHELL = 'http://localhost:4410';
const welcome = { channel: 'canvas', type: 'welcome' };

/** A message as the browser would deliver it, from the given window and origin. */
const deliver = (origin: string, source: Window | null = window.parent, data: unknown = welcome) =>
  window.dispatchEvent(new MessageEvent('message', { origin, source, data }));

const stranger = () => ({}) as Window;

beforeEach(() => {
  happyDOM.setURL('http://localhost:4420/');
  vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('waitForShell', () => {
  it('starts when the shell answers', () => {
    const started = vi.fn();
    waitForShell('4410', started);
    deliver(SHELL);
    expect(started).toHaveBeenCalledExactlyOnceWith(SHELL);
  });

  it('hands on the ticket a published board welcomes its draft with', () => {
    const started = vi.fn();
    waitForWelcome(() => true, started);
    deliver('https://boards.example', window.parent, { ...welcome, ticket: 't1' });
    expect(started).toHaveBeenCalledExactlyOnceWith('https://boards.example', 't1');
  });

  it('stays off for an answer from another origin, even from the parent', () => {
    const started = vi.fn();
    waitForShell('4410', started);
    deliver('http://evil.example');
    deliver('http://localhost:9999');
    expect(started).not.toHaveBeenCalled();
    deliver(SHELL); // Takes its listener away, for the next test.
  });

  it('stays off for an answer from a window that is not its parent', () => {
    const started = vi.fn();
    waitForShell('4410', started);
    deliver(SHELL, stranger());
    expect(started).not.toHaveBeenCalled();
    deliver(SHELL);
  });
});

describe('listenToShell', () => {
  const message = { channel: 'canvas', type: 'deselect' };

  it('takes what the shell sends', () => {
    const heard = vi.fn();
    listenToShell(SHELL, heard);
    deliver(SHELL, window.parent, message);
    expect(heard).toHaveBeenCalledExactlyOnceWith(message);
  });

  it('ignores another origin, even from the parent', () => {
    const heard = vi.fn();
    listenToShell(SHELL, heard);
    deliver('http://evil.example', window.parent, message);
    expect(heard).not.toHaveBeenCalled();
  });

  it('ignores another window on the right origin, and anything off the channel', () => {
    const heard = vi.fn();
    listenToShell(SHELL, heard);
    deliver(SHELL, stranger(), message);
    deliver(SHELL, window.parent, { type: 'deselect' });
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('waitForWelcome', () => {
  it('starts on the first answer the rule accepts, and only once', () => {
    const started = vi.fn();
    waitForWelcome((origin) => origin === 'https://board.example', started);
    deliver('https://other.example');
    deliver('https://board.example', stranger());
    expect(started).not.toHaveBeenCalled();
    deliver('https://board.example');
    deliver('https://board.example');
    expect(started).toHaveBeenCalledExactlyOnceWith('https://board.example');
  });

  it('says hello to the parent, carrying nothing', () => {
    const post = vi.mocked(window.parent.postMessage);
    waitForWelcome(
      () => true,
      () => {},
    );
    expect(post).toHaveBeenCalledWith({ channel: 'canvas', type: 'hello' }, '*');
    deliver('https://any.example');
  });
});

it('takes what the project leaves out before it is welcomed, so it never says a word without knowing it', () => {
  const at: string[][] = [];
  waitForShell('4410', () => at.push(leavingOut()));
  const told = { channel: 'canvas', type: 'leave-out', selectors: ['.who'] };
  deliver('http://evil.example', window.parent, { ...told, selectors: ['.not'] });
  deliver(SHELL, window.parent, told);
  deliver(SHELL);
  expect(at).toEqual([['.who']]);
  leaveOut([]);
});
