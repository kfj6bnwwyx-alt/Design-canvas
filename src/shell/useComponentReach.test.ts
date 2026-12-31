// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_ROUTES } from '../model/editPages.ts';
import type { ComponentDetail } from '../shared/components.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import { reachAnswered, reachCounts } from './reachStore.ts';
import type { ElementSelection } from './selection.ts';
import { renderHook } from './testRender.ts';
import { useComponentReach } from './useComponentReach.ts';

const detail: ComponentDetail = {
  id: 'src/Row.tsx#Row',
  name: 'Row',
  file: 'src/Row.tsx',
  line: 1,
  end: 9,
  page: false,
  maybePage: false,
  uses: ['src/Home.tsx'],
  about: null,
  parts: [],
  unread: false,
  partial: false,
  countable: 'yes',
  tokens: [],
  usedIn: [{ file: 'src/Home.tsx', count: 1 }],
};
let said = detail;
vi.mock('./componentsAsk.ts', () => ({ askComponent: async () => said }));

const { id, name, file } = detail;
const owner = {
  waiting: false,
  couldMark: false,
  owner: { kind: 'component' as const, id, name, file, line: 2, declaredAt: 1, uses: 1 },
};
const selected = {
  kind: 'element',
  frameId: 'a',
  el: { id: 'li', page: '/', selector: 'li', text: 'Lamp', html: '<li>', source: 'src/Row.tsx:2:3', styles: {} },
} as unknown as ElementSelection;

/** The switch once the server has said what the component is, and the one screen that three are side by side in it. */
async function words(more: Partial<ComponentDetail>) {
  said = { ...detail, ...more };
  const sent: ShellMessage[] = [];
  const hook = renderHook(() =>
    useComponentReach({
      owner,
      selected,
      inspectors: { send: (_id, msg) => sent.push(msg) },
      frames: [{ id: 'a' }],
      edits: {
        list: [],
        pages: NO_ROUTES,
        groupOf: () => '',
        setReach: () => {},
        stampReach: () => {},
        isVerified: () => false,
      },
      checkpoint: () => {},
    }),
  );
  await act(async () => {});
  const asked = sent.find((m) => m.type === 'count-instances');
  act(() =>
    reachAnswered('a', {
      type: 'reach-counted',
      requestId: asked?.type === 'count-instances' ? asked.ask.requestId : '',
      count: 3,
      capped: false,
      marked: true,
      settled: true,
      place: { usedIn: 'src/Home.tsx:4:7', together: 3 },
    }),
  );
  const got = hook.result.current?.words;
  hook.unmount();
  return got;
}

afterEach(() => reachCounts.stop());

describe('the switch’s count', () => {
  it('is what the page found, where every one can be told', async () => {
    expect(await words({})).toMatchObject({ everyNote: '3 found on the board, 1 file', one: 'Every row of this list' });
  });

  it('is at least that, or can’t be made, where the component’s own page says so', async () => {
    expect((await words({ countable: 'some' }))?.everyNote).toBe('at least 3 found on the board, 1 file');
    expect((await words({ countable: 'no' }))?.everyNote).toBe('can’t count these here, 1 file');
  });

  it('claims neither a list nor whole counts where some uses can’t be told', async () => {
    expect(await words({ partial: true })).toMatchObject({
      everyNote: 'at least 3 found on the board, at least 1 file',
      one: 'Only this one',
    });
  });
});
