// What a token edit does in the screens: preview, take away and show again (editPreviews.ts, editOperations.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx } from '../model/editFixtures.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { applyToken, type EditWork, replayIn, resetElement, resetEverything, restoreList } from './editOperations.ts';
import { editPreviews } from './editPreviews.ts';
import { rawCss } from './scaleCore.ts';

const frame = (id: string, path = '/', variantOf?: string): FrameModel =>
  ({
    id,
    path,
    device: 'Laptop',
    x: 0,
    y: 0,
    ...(variantOf && { variant: { name: 'V', of: variantOf } }),
  }) as FrameModel;

function setup(frames: FrameModel[]) {
  const latest = { current: [] as TrackedEdit[] };
  const send = vi.fn();
  const inspectors = { send } as unknown as Inspectors;
  const work: EditWork = {
    latest,
    changeEdits: (edit) => {
      latest.current = edit(latest.current);
    },
    inspectors,
    frames,
    previews: editPreviews(frames, inspectors),
    scale: rawCss,
    context: ctx(),
  };
  return { work, latest, send };
}

const tokenMessages = (send: ReturnType<typeof vi.fn>) =>
  (send.mock.calls as [string, ShellMessage][])
    .filter(([, m]) => m.type === 'set-token')
    .map(([id, m]) => [id, (m as { value: string | null }).value] as [string, string | null]);

const brand = (to: string) => ({ name: '--brand', from: '#111111', to });

let three: ReturnType<typeof setup>;
beforeEach(() => {
  three = setup([frame('f1'), frame('v', '/', 'f1'), frame('f3', '/other')]);
});

describe('applyToken', () => {
  it('previews in every screen, variants and other pages too, and records the one edit', () => {
    applyToken(three.work, brand('#ff0000'));
    expect(tokenMessages(three.send)).toEqual([
      ['f1', '#ff0000'],
      ['v', '#ff0000'],
      ['f3', '#ff0000'],
    ]);
    expect(three.latest.current).toHaveLength(1);
    expect(three.latest.current[0].elementId).toBe('token:--brand');
  });

  it('takes the preview away again when the value goes back to the page’s', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    applyToken(three.work, brand('#111111'));
    expect(three.latest.current).toEqual([]);
    expect(tokenMessages(three.send)).toEqual([
      ['f1', null],
      ['v', null],
      ['f3', null],
    ]);
  });
});

describe('resetting', () => {
  it('resetElement takes the token’s edit and its preview from every screen', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    resetElement(three.work, 'token:--brand');
    expect(three.latest.current).toEqual([]);
    expect(tokenMessages(three.send)).toHaveLength(3);
    expect(tokenMessages(three.send).every(([, v]) => v === null)).toBe(true);
  });

  it('resetEverything does too, which a reset of every element’s previews would not reach', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    resetEverything(three.work);
    expect(three.latest.current).toEqual([]);
    expect(tokenMessages(three.send).map(([id]) => id)).toEqual(['f1', 'v', 'f3']);
  });
});

describe('undo and redo', () => {
  it('put the token back in every screen, and take it away again', () => {
    applyToken(three.work, brand('#ff0000'));
    const withToken = three.latest.current;
    restoreList(three.work, []);
    expect(tokenMessages(three.send).slice(3)).toEqual([
      ['f1', null],
      ['v', null],
      ['f3', null],
    ]);
    three.send.mockClear();
    restoreList(three.work, withToken);
    expect(tokenMessages(three.send)).toEqual([
      ['f1', '#ff0000'],
      ['v', '#ff0000'],
      ['f3', '#ff0000'],
    ]);
  });
});

describe('replayIn', () => {
  it('shows the token in a screen that loads later, whatever its page and version', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    replayIn(three.work, 'v', '/anything');
    expect(tokenMessages(three.send)).toEqual([['v', '#ff0000']]);
  });

  it('leaves it out when it is already in the source, so a preview never masks the real result', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    replayIn(three.work, 'v', '/anything', () => true);
    expect(three.send).not.toHaveBeenCalled();
  });

  it('shows one that is in the source but that no page has yet', () => {
    applyToken(three.work, brand('#ff0000'));
    three.send.mockClear();
    three.work.context = { ...three.work.context, unshown: () => true };
    replayIn(three.work, 'v', '/anything', () => true);
    expect(tokenMessages(three.send)).toEqual([['v', '#ff0000']]);
  });
});
