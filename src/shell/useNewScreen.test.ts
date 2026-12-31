// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { screenDraw } from './screenDraw.ts';
import { renderHook } from './testRender.ts';
import { DRAFT_NOT_MADE, type NewScreenOptions, useNewScreen } from './useNewScreen.ts';

const first: FrameModel = { id: 'a', path: '/', device: 'Mobile', x: 0, y: 0 };
const board: Board = { frames: [first], notes: [], connectors: [] };
const drawn = { box: { x: 1000, y: 0, width: 390, height: 600 }, device: 'Mobile', height: 600 };

const setup = () => {
  const calls: string[] = [];
  const addDrawn = vi.fn((frame: FrameModel) => {
    calls.push('add');
    return frame;
  });
  const options = {
    boards: { board, sizes: {}, addDrawn },
    selection: { active: first, selectItem: vi.fn() },
    checkpoint: vi.fn(() => calls.push('checkpoint')),
    reveal: vi.fn(),
    say: vi.fn(),
    setTool: vi.fn(),
    worldAt: vi.fn(({ x, y }: { x: number; y: number }) => ({ x: x * 2, y: y * 2 })),
    ask: vi.fn(async () => true),
    noApp: false,
    unavailable: null,
  } satisfies NewScreenOptions;
  const { result } = renderHook(() => useNewScreen(options));
  return { api: result.current, options, addDrawn, calls };
};

describe('useNewScreen', () => {
  it('adds one screen where it was drawn, as one step of its own, and selects it', () => {
    const { api, options, addDrawn, calls } = setup();
    api.addPage(drawn, '/pricing-plans');
    expect(calls).toEqual(['checkpoint', 'add']);
    const made = addDrawn.mock.calls[0][0];
    expect(made).toMatchObject({ path: '/pricing-plans', name: 'Pricing plans', x: 1000, y: 0, height: 600 });
    expect(options.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: made.id });
    expect(options.setTool).toHaveBeenCalledWith('inspect');
    // Where it was drawn is where the person is looking: the view stays put.
    expect(options.reveal).not.toHaveBeenCalled();
  });

  it('adds nothing where something has come to be since it was drawn, and says what', () => {
    const { api, options, addDrawn } = setup();
    api.addPage({ ...drawn, box: { ...drawn.box, x: 0 } }, '/pricing');
    expect(addDrawn).not.toHaveBeenCalled();
    expect(options.checkpoint).not.toHaveBeenCalled();
    expect(options.say).toHaveBeenCalledWith("The screen wasn't added: Over Mobile.");
    expect(options.setTool).not.toHaveBeenCalled();
  });

  it('takes the board’s own point for a screen drawn here, at the size of the screen in use', () => {
    const { api, addDrawn } = setup();
    screenDraw.clear();
    api.drawHere({ x: 500, y: 50 });
    expect(screenDraw.pending()).toEqual({
      phase: 'chosen',
      drawn: { box: { x: 1000, y: 100, width: 390, height: 844 }, device: 'Mobile' },
      anchor: { x: 1000, y: 100 },
      why: null,
    });
    // Nothing is added until it's told what it shows.
    expect(addDrawn).not.toHaveBeenCalled();
    api.drawHere({ x: 0, y: 0 });
    expect(screenDraw.pending()).toMatchObject({ why: 'Over Mobile' });
    screenDraw.clear();
  });

  it('places a screen of a chosen size beside the one in use, and brings it into view', () => {
    const { api, options, addDrawn } = setup();
    api.addPageAtSize({ device: 'Tablet' }, '/about');
    expect(addDrawn.mock.calls[0][0]).toMatchObject({ device: 'Tablet', x: 470, y: 0 });
    expect(options.reveal).toHaveBeenCalledOnce();
  });
});

describe('useNewScreen drafting', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answers = (ok: boolean) => {
    const fetched = vi.fn(async () => ({ ok, json: async () => ({ slug: 'new-draft', name: 'New draft' }) }));
    vi.stubGlobal('fetch', fetched);
    return fetched;
  };

  it('makes no file until asked, then one screen, then asks Claude about it', async () => {
    const fetched = answers(true);
    const { api, options, addDrawn, calls } = setup();
    expect(fetched).not.toHaveBeenCalled();
    await api.addDraft(drawn, 'A pricing page');
    expect(fetched).toHaveBeenCalledExactlyOnceWith('/__canvas/api/drafts', { method: 'POST' });
    expect(calls).toEqual(['checkpoint', 'add']);
    expect(addDrawn.mock.calls[0][0]).toMatchObject({ path: '/__canvas-draft/new-draft', name: 'New draft', x: 1000 });
    expect(options.ask).toHaveBeenCalledExactlyOnceWith({
      prompt: 'A pricing page',
      mode: 'change',
      target: { page: '/__canvas-draft/new-draft', device: 'Mobile', height: 600, name: 'New draft' },
    });
    expect(options.setTool).toHaveBeenCalledWith('inspect');
  });

  it('tells Claude the height that was drawn', async () => {
    answers(true);
    const { api, options } = setup();
    await api.addDraft({ ...drawn, height: 640, box: { ...drawn.box, height: 640 } }, 'A pricing page');
    expect(options.ask.mock.calls[0]).toMatchObject([{ target: { device: 'Mobile', height: 640 } }]);
  });

  it('adds an empty draft, and asks nothing, with no prompt', async () => {
    answers(true);
    const { api, options, addDrawn } = setup();
    await api.addDraft(drawn, '');
    expect(addDrawn).toHaveBeenCalledOnce();
    expect(options.ask).not.toHaveBeenCalled();
  });

  it('adds nothing when the server makes no file, and says so', async () => {
    answers(false);
    const { api, options, addDrawn } = setup();
    await api.addDraft(drawn, 'A pricing page');
    expect(addDrawn).not.toHaveBeenCalled();
    expect(options.checkpoint).not.toHaveBeenCalled();
    expect(options.say).toHaveBeenCalledWith(DRAFT_NOT_MADE);
    expect(options.ask).not.toHaveBeenCalled();
  });

  it('makes no file for a place that is taken', async () => {
    const fetched = answers(true);
    const { api } = setup();
    await api.addDraft({ ...drawn, box: { ...drawn.box, x: 0 } }, 'A pricing page');
    expect(fetched).not.toHaveBeenCalled();
  });

  it('gives the text back when the request never reaches Claude', async () => {
    answers(true);
    const { api, options } = setup();
    options.ask.mockResolvedValueOnce(false);
    await api.addDraft(drawn, 'A pricing page');
    await vi.waitFor(() => expect(options.say).toHaveBeenCalledWith(expect.stringContaining('A pricing page'), true));
  });
});

describe('useNewScreen landing', () => {
  it('says where a screen of a size would land, and adds nothing', () => {
    const { api, addDrawn } = setup();
    expect(api.landing({ device: 'Mobile' })).toMatchObject({ width: 390, height: 844 });
    expect(addDrawn).not.toHaveBeenCalled();
  });
});
