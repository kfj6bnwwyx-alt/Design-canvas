// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { renderHook } from '../shell/testRender.ts';
import { unheardClick } from './unheardClick.ts';
import { useBoardClicks } from './useBoardClicks.ts';
import type { ViewerTool } from './viewerState.ts';

/** A screen's frame, 400 by 800, drawn at half its size with its corner at 100, 50. */
function frameOnBoard() {
  document.body.innerHTML = '<div data-screen-id="f_one"><p>Label</p><iframe></iframe></div><main></main>';
  const frame = document.querySelector('iframe') as HTMLIFrameElement;
  Object.defineProperties(frame, { clientWidth: { value: 400 }, clientHeight: { value: 800 } });
  frame.getBoundingClientRect = () => new DOMRect(100, 50, 200, 400);
  return frame;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('unheardClick', () => {
  it('knows a click the browser aimed at the frame itself, in the px of the screen', () => {
    const target = frameOnBoard();
    expect(unheardClick({ target, clientX: 150, clientY: 100 })).toEqual({ screen: 'f_one', at: { x: 100, y: 100 } });
  });

  it('keeps the spot on the screen when the board moved it from under the click', () => {
    const target = frameOnBoard();
    expect(unheardClick({ target, clientX: 90, clientY: 900 })?.at).toEqual({ x: 0, y: 800 });
  });

  it('knows one aimed at the box around the frame, which the frame fills', () => {
    const target = frameOnBoard().parentElement;
    expect(unheardClick({ target, clientX: 150, clientY: 100 })).toEqual({ screen: 'f_one', at: { x: 100, y: 100 } });
  });

  it('is no other click: on the screen’s label, on the board, or on a frame that is no screen', () => {
    frameOnBoard();
    for (const target of [document.querySelector('p'), document.querySelector('main'), null])
      expect(unheardClick({ target, clientX: 150, clientY: 100 })).toBeNull();
    const target = document.createElement('iframe');
    const picture = document.createElement('div');
    picture.dataset.screenId = 'f_two';
    document.body.append(target, picture);
    expect(unheardClick({ target, clientX: 150, clientY: 100 })).toBeNull();
    expect(unheardClick({ target: picture, clientX: 150, clientY: 100 })).toBeNull();
  });
});

describe('a click no page heard', () => {
  const clicked = (tool: ViewerTool) => {
    const setDraft = vi.fn();
    const frame = { id: 'f_one', path: '/', device: 'Mobile', x: 1000, y: 0 };
    const { result } = renderHook(() =>
      useBoardClicks({
        published: { board: { frames: [frame] }, sources: {} } as unknown as PublishedBoard,
        state: { tool, setDraft } as never,
        notice: {} as never,
        pictures: {} as never,
        pages: { f_one: '/orders' },
        noInspector: () => false,
        askToOpen: () => {},
        clearElement: () => {},
        showComments: () => {},
      }),
    );
    result.current.onUnheard({ screen: 'f_one', at: { x: 40, y: 60 } });
    return setDraft;
  };

  it('starts a comment on the screen at that spot, of the page it shows now, with the Comment tool', () => {
    const [draft] = clicked('comment').mock.calls[0];
    expect(draft).toMatchObject({ screen: 'f_one', at: { x: 1040, y: 60 } });
    expect(draft.anchor).toMatchObject({ kind: 'screen', page: '/orders' });
  });

  it('does nothing with the others: only the page could say what was under it', () => {
    expect(clicked('inspect')).not.toHaveBeenCalled();
    expect(clicked('look')).not.toHaveBeenCalled();
  });
});
