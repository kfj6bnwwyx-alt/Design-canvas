// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { instanceCounts, ofCountable, onBoardText } from './instanceCounts.ts';
import { restingScreens } from './restingScreens.ts';
import { renderHook } from './testRender.ts';
import { tellInstances, useInstances } from './useInstances.ts';

const frames = [{ id: 'a' }, { id: 'b' }];
const card = {
  countable: 'yes' as 'yes' | 'no',
  id: 'src/Card.tsx#Card',
  name: 'Card',
  file: 'src/Card.tsx',
  line: 1,
  end: 9,
  uses: ['src/App.tsx'],
};

afterEach(() => instanceCounts.stop());

function shown() {
  const sent: [string, ShellMessage][] = [];
  const inspectors = { send: (id: string, msg: ShellMessage) => sent.push([id, msg]) };
  let detail: typeof card | null = card;
  const hook = renderHook(() => useInstances(inspectors, frames, detail));
  const set = (next: typeof card | null) => {
    detail = next;
    hook.rerender();
  };
  return { sent, inspectors, hook, set };
}

describe('useInstances', () => {
  it('asks every screen as a component’s page opens, and stops them as it closes', () => {
    const { sent, set, hook } = shown();
    expect(sent.map(([id, m]) => [id, m.type === 'show-instances' && m.ask?.file])).toEqual([
      ['a', 'src/Card.tsx'],
      ['b', 'src/Card.tsx'],
    ]);
    sent.length = 0;
    set(null);
    expect(sent.map(([, m]) => m)).toEqual([
      { type: 'show-instances', ask: null },
      { type: 'show-instances', ask: null },
    ]);
    hook.unmount();
  });

  it('asks again with the outlines on, and tells a screen that loads', () => {
    const { sent, inspectors, hook } = shown();
    sent.length = 0;
    act(() => hook.result.current.toggleOutline());
    expect(sent[0][1]).toMatchObject({ ask: { outline: true } });
    expect(hook.result.current.outlined).toBe(true);
    sent.length = 0;
    tellInstances(inspectors, 'b');
    expect(sent).toHaveLength(1);
    hook.unmount();
  });

  it('selects one once the screen is live', async () => {
    const { sent, hook } = shown();
    sent.length = 0;
    await act(async () => hook.result.current.goTo('b'));
    expect(sent).toEqual([['b', { type: 'go-to-instance', ask: instanceCounts.ask() }]]);
    hook.unmount();
  });

  it('still goes to one when the page is left before the screen is live', async () => {
    const { sent, hook, set } = shown();
    restingScreens.rest(['b']);
    sent.length = 0;
    act(() => hook.result.current.goTo('b'));
    set(null);
    await act(async () => restingScreens.pageLoaded('b'));
    expect(sent.at(-1)).toMatchObject(['b', { type: 'go-to-instance', ask: { file: 'src/Card.tsx' } }]);
    hook.unmount();
  });

  it('asks of one its own elements can’t tell too, by its name, since a page’s build may', () => {
    const { sent, set, hook } = shown();
    sent.length = 0;
    set({ ...card, id: 'src/Name.tsx#Name', name: 'Name', countable: 'no' });
    expect(sent.map(([id, m]) => [id, m.type === 'show-instances' && m.ask?.name])).toEqual([
      ['a', 'Name'],
      ['b', 'Name'],
    ]);
    expect(onBoardText(ofCountable(hook.result.current.on, 'no'))).toBe('The canvas can’t count these here');
    hook.unmount();
  });
});
