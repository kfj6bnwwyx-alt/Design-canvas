import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseBoth, chooseRun, chosenRun, loadRunChoice, openRunChoice } from './runChoiceStore.ts';

afterEach(() => {
  openRunChoice(null);
  vi.unstubAllGlobals();
});

function storage(kept: Record<string, string> = {}) {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void Object.assign(kept, { [k]: v }),
    removeItem: (k: string) => void delete kept[k],
  });
  return kept;
}

describe('what Claude is started with', () => {
  it('goes with a request once chosen, and is kept for one project', () => {
    const kept = storage();
    openRunChoice('a');
    expect(chosenRun()).toEqual({});
    chooseRun('model', 'haiku');
    chooseRun('effort', 'low');
    expect(chosenRun()).toEqual({ run: { model: 'haiku', effort: 'low' } });

    openRunChoice('b');
    expect(chosenRun()).toEqual({});
    openRunChoice('a');
    expect(chosenRun()).toEqual({ run: { model: 'haiku', effort: 'low' } });

    // Back to the default for both leaves nothing behind.
    chooseRun('model', 'default');
    expect(chosenRun()).toEqual({ run: { effort: 'low' } });
    chooseRun('effort', 'default');
    expect(chosenRun()).toEqual({});
    expect(kept).toEqual({});
  });

  it('takes both at once, and neither when one isn’t offered', () => {
    const kept = storage();
    openRunChoice('a');
    chooseBoth('opus', 'high');
    expect(chosenRun()).toEqual({ run: { model: 'opus', effort: 'high' } });
    chooseBoth('sonnet', 'highest');
    expect(chosenRun()).toEqual({ run: { model: 'opus', effort: 'high' } });
    chooseBoth('default', 'default');
    expect(chosenRun()).toEqual({});
    expect(kept).toEqual({});
  });

  it('is nothing for what the canvas doesn’t offer, kept there or picked, and works with no storage', () => {
    storage({ 'canvas:run-choice:a': '{"model":"gone"}', 'canvas:run-choice:b': 'not json' });
    expect(loadRunChoice('a')).toEqual({});
    expect(loadRunChoice('b')).toEqual({});
    vi.stubGlobal('localStorage', undefined);
    openRunChoice('c');
    chooseRun('model', 'nonsense');
    expect(chosenRun()).toEqual({});
    chooseRun('model', 'opus');
    expect(chosenRun()).toEqual({ run: { model: 'opus' } });
  });
});
