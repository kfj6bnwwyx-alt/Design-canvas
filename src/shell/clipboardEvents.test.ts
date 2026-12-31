// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasItem, FrameModel, Note } from '../model/board.ts';
import { boardClipboard, type Clip } from './boardClipboard.ts';
import { type ClipboardBoard, onCopy, onPaste } from './clipboardEvents.ts';
import { CLIP_TYPE, clipPayload, OTHER_PROJECT } from './clipTransfer.ts';

const frame: FrameModel = { id: 'f_a', path: '/orders', device: 'Laptop', x: 0, y: 0 };
const note: Note = { id: 'n_a', x: 0, y: 0, runs: [{ text: 'Hello' }] };
const frameClip: Clip = { kind: 'frame', frame, size: { width: 1280, height: 800 } };
const noteClip: Clip = { kind: 'note', note, height: 120 };

/** A clipboard event with a data store, which is all the handlers use. */
function eventWith(store: Record<string, string>, target: EventTarget | null = document.body) {
  const e = {
    target,
    clipboardData: { setData: (t: string, v: string) => (store[t] = v), getData: (t: string) => store[t] ?? '' },
    preventDefault: vi.fn(),
  };
  return e as unknown as ClipboardEvent & { preventDefault: ReturnType<typeof vi.fn> };
}

function boardOf(selected: CanvasItem | null, clip: Clip | null = null) {
  const calls = { copy: 0, paste: 0, told: [] as string[] };
  const board: ClipboardBoard = {
    selected: () => selected,
    copy: () => {
      calls.copy++;
      if (clip) boardClipboard.set(clip);
    },
    paste: () => {
      calls.paste++;
    },
    tell: (t) => calls.told.push(t),
    project: () => 'proj',
    behindDialog: () => false,
  };
  return { board, calls };
}

beforeEach(() => boardClipboard.set(null));
afterEach(() => {
  document.body.innerHTML = '';
});

describe('onCopy', () => {
  it('writes our format and plain text for a chosen screen or note', () => {
    const store: Record<string, string> = {};
    const { board, calls } = boardOf({ kind: 'note', id: 'n_a' }, noteClip);
    const e = eventWith(store);
    onCopy(e, board);
    expect(calls.copy).toBe(1);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(store['text/plain']).toBe('Hello');
    const { at } = JSON.parse(store[CLIP_TYPE] ?? '{}');
    expect(store[CLIP_TYPE]).toBe(clipPayload(noteClip, 'proj', at).json);
  });

  it('leaves a copy with nothing chosen, or the text of a field, to the browser', () => {
    const none = boardOf(null);
    const e = eventWith({});
    onCopy(e, none.board);
    expect(e.preventDefault).not.toHaveBeenCalled();
    const input = document.createElement('input');
    document.body.append(input);
    const chosen = boardOf({ kind: 'frame', id: 'f_a' }, frameClip);
    const inField = eventWith({}, input);
    onCopy(inField, chosen.board);
    expect(chosen.calls.copy).toBe(0);
    expect(inField.preventDefault).not.toHaveBeenCalled();
  });
});

describe('onPaste', () => {
  it("pastes a copy of ours from the system clipboard, as another tab's", () => {
    const store = { [CLIP_TYPE]: clipPayload(noteClip, 'proj').json, 'text/plain': 'Hello' };
    const { board, calls } = boardOf(null);
    const e = eventWith(store);
    onPaste(e, board);
    expect(boardClipboard.get()).toEqual(noteClip);
    expect(calls.paste).toBe(1);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it("pastes another project's note but refuses its screen with a line", () => {
    const { board, calls } = boardOf(null);
    onPaste(eventWith({ [CLIP_TYPE]: clipPayload(noteClip, 'elsewhere').json }), board);
    expect(calls.paste).toBe(1);
    onPaste(eventWith({ [CLIP_TYPE]: clipPayload(frameClip, 'elsewhere').json }), board);
    expect(calls.paste).toBe(1);
    expect(calls.told).toEqual([OTHER_PROJECT]);
  });

  it('with ordinary text pastes what this tab copied, as before', () => {
    boardClipboard.set(frameClip);
    const { board, calls } = boardOf(null);
    onPaste(eventWith({ 'text/plain': 'just some words' }), board);
    expect(calls.paste).toBe(1);
    expect(boardClipboard.get()).toBe(frameClip);
  });

  it('is left alone in a field', () => {
    const input = document.createElement('textarea');
    document.body.append(input);
    const { board, calls } = boardOf(null);
    const e = eventWith({ [CLIP_TYPE]: clipPayload(noteClip, 'proj').json }, input);
    onPaste(e, board);
    expect(calls.paste).toBe(0);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('is left alone behind a dialog', () => {
    const { board, calls } = boardOf(null);
    onPaste(eventWith({}), { ...board, behindDialog: () => true });
    expect(calls.paste).toBe(0);
  });
});
