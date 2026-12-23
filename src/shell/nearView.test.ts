// @vitest-environment happy-dom

import { act, createElement, createRef, type RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAR_FOR, isNear, useNearView, watchNear } from './nearView.ts';

const stage = { left: 0, top: 0, right: 1000, bottom: 800 };
const at = (left: number, top: number) => ({ left, top, right: left + 200, bottom: top + 100 });

describe('isNear', () => {
  it('takes in what is within half a stage of it, on every side', () => {
    for (const box of [at(400, 300), at(1499, 0), at(-699, 0), at(0, 1199), at(0, -499)]) {
      expect(isNear(box, stage), JSON.stringify(box)).toBe(true);
    }
    for (const box of [at(1500, 0), at(-700, 0), at(0, 1200), at(0, -500)]) {
      expect(isNear(box, stage), JSON.stringify(box)).toBe(false);
    }
  });
});

describe('watchNear', () => {
  let seen: (near: boolean) => void;
  const disconnect = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          seen = (near) => told([{ isIntersecting: !near }, { isIntersecting: near }]);
        }
        observe() {}
        disconnect = disconnect;
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('says near at once, and far only once it has stayed far', () => {
    const say = vi.fn();
    const stop = watchNear(document.body, document.body, say);
    seen(true);
    expect(say.mock.calls).toEqual([[true]]);
    seen(false);
    vi.advanceTimersByTime(FAR_FOR - 1);
    seen(true);
    vi.advanceTimersByTime(FAR_FOR);
    expect(say.mock.calls).toEqual([[true], [true]]);
    seen(false);
    vi.advanceTimersByTime(FAR_FOR);
    expect(say).toHaveBeenLastCalledWith(false);
    seen(false);
    stop();
    vi.advanceTimersByTime(FAR_FOR);
    expect(say).toHaveBeenCalledTimes(3);
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

interface BoxProps {
  watched: boolean;
  left: number;
  box: RefObject<HTMLDivElement>;
  said: boolean[];
}

function Box({ watched, left, box, said }: BoxProps) {
  said.push(useNearView(box, watched));
  return createElement('div', {
    ref: (el: HTMLDivElement | null) => {
      if (el) el.getBoundingClientRect = () => ({ left, top: 0, right: left + 10, bottom: 10 }) as DOMRect;
      box.current = el as HTMLDivElement;
    },
  });
}

describe('useNearView', () => {
  let tell: (near: boolean) => void;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          tell = (near) => told([{ isIntersecting: near }]);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Renders a box `left` px into a stage 1000 wide, and says every answer the hook gave. */
  function mount(left: number) {
    const stage = document.createElement('div');
    stage.className = 'stage';
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1000, bottom: 800 }) as DOMRect;
    document.body.append(stage);
    const ref = createRef<HTMLDivElement>() as RefObject<HTMLDivElement>;
    const said: boolean[] = [];
    const root = createRoot(stage);
    const at = (watched: boolean) => createElement(Box, { watched, left, box: ref, said });
    return { said, render: (watched: boolean) => act(() => root.render(at(watched))) };
  }

  it('never says near for one that is far from the first', async () => {
    const box = mount(5000);
    await box.render(true);
    expect(box.said).not.toContain(true);
  });

  it('keeps what is there while it starts being watched near, and says far only after a while', async () => {
    vi.useFakeTimers();
    const box = mount(100);
    await box.render(false);
    box.said.length = 0;
    await box.render(true);
    expect(box.said).not.toContain(false);
    await act(async () => {
      tell(false);
      vi.advanceTimersByTime(FAR_FOR);
    });
    expect(box.said.at(-1)).toBe(false);
    vi.useRealTimers();
  });
});
