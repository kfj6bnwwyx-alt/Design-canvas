// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { instanceCounts } from './instanceCounts.ts';
import { renderHook } from './testRender.ts';
import { tellInstances, useInstances } from './useInstances.ts';

const frames = [{ id: 'a' }, { id: 'b' }];
const card = { id: 'src/Card.tsx#Card', file: 'src/Card.tsx', line: 1, end: 9, uses: ['src/App.tsx'] };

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
    expect(sent.map(([id, m]) => [id, m.type])).toEqual([
      ['b', 'show-instances'],
      ['b', 'go-to-instance'],
    ]);
    hook.unmount();
  });
});
