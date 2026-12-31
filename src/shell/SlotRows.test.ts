// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Contents, SlotRow } from '../shared/components.ts';
import { askPrefill } from './askPrefill.ts';
import { SlotRows } from './SlotRows.tsx';
import { render } from './testRender.ts';

const contents: Contents = { at: 'Card.tsx:2:1', around: null, held: [], bare: true };

afterEach(() => vi.unstubAllGlobals());

async function shown(rows: SlotRow[]) {
  const asked: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push([url, JSON.parse(String(init.body))]);
    return { ok: true, status: 200, json: async () => rows };
  });
  vi.stubGlobal(
    'EventSource',
    class {
      addEventListener() {}
      removeEventListener() {}
      close() {}
    },
  );
  askPrefill.askable(true);
  let view = null as unknown as ReturnType<typeof render>;
  await act(async () => {
    view = render(createElement(SlotRows, { id: 'Card.tsx#Card', name: 'Card', contents }));
  });
  return { ...view, asked };
}

describe('SlotRows', () => {
  it('asks what the slots hold and says it, with a button that begins a sentence', async () => {
    const { host, asked, unmount } = await shown([{ name: 'children', holds: 'Button', usual: [] }]);
    expect(asked).toEqual([['/__canvas/api/components/slots', { id: 'Card.tsx#Card', contents }]]);
    expect(host.textContent).toContain('children');
    expect(host.textContent).toContain('Button');
    act(() => host.querySelector<HTMLButtonElement>('button')?.click());
    expect(askPrefill.take()?.text).toBe('In the “children” slot of Card, change ');
    unmount();
  });

  it('offers Add for an empty one, and says what the code usually puts in several', async () => {
    const empty = await shown([{ name: 'children', holds: 'Nothing shown', usual: [] }]);
    expect(empty.host.querySelector('button')?.textContent).toBe('Add…');
    empty.unmount();
    const several = await shown([
      { name: 'header', holds: null, usual: ['Title'] },
      { name: 'children', holds: null, usual: [] },
    ]);
    expect(several.host.textContent).toContain('Code usually puts Title');
    several.unmount();
  });

  it('shows nothing where the component has no slot here', async () => {
    const { host, unmount } = await shown([]);
    expect(host.textContent).toBe('');
    unmount();
  });
});
