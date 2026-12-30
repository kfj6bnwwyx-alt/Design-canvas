// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { OwnerSubject } from './ownerAsk.ts';
import { renderHook } from './testRender.ts';
import { REST, useOwner } from './useOwner.ts';

/** The server's events, sent by the test. */
class FakeEvents {
  static at: FakeEvents | null = null;
  private readonly heard = new Map<string, (e: unknown) => void>();
  constructor() {
    FakeEvents.at = this;
  }
  addEventListener(event: string, listener: (e: unknown) => void) {
    this.heard.set(event, listener);
  }
  removeEventListener(event: string) {
    this.heard.delete(event);
  }
  close() {}
  say(event: string) {
    this.heard.get(event)?.({ data: '{}' });
  }
}

const of = (id: string): OwnerSubject => ({
  frameId: 'f1',
  el: { id, selector: `.${id}`, classes: id, html: '<p>', text: '' },
  couldMark: false,
});
const page = (line: number) => ({ kind: 'page', file: 'src/A.tsx', line });

let asked: string[] = [];
let line = 1;
beforeEach(() => {
  asked = [];
  line = 1;
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', FakeEvents);
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    asked.push(JSON.parse(body).classes);
    return new Response(JSON.stringify(page(line)));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const rest = () => act(() => vi.advanceTimersByTimeAsync(REST));

function hook(first: OwnerSubject | null) {
  let subject = first;
  const { result, rerender, unmount } = renderHook(() => useOwner(subject));
  const select = (next: OwnerSubject | null) => {
    subject = next;
    rerender();
  };
  return { result, select, unmount };
}

it('asks only about the element a selection rests on', async () => {
  const { result, select, unmount } = hook(of('a'));
  select(of('b'));
  select(of('c'));
  expect(result.current).toMatchObject({ waiting: true, owner: null });
  await act(() => vi.advanceTimersByTimeAsync(REST - 20));
  expect(asked).toEqual([]);
  await rest();
  expect(asked).toEqual(['c']);
  expect(result.current).toMatchObject({ waiting: false, owner: page(1) });
  select(null);
  expect(result.current).toBeNull();
  unmount();
});

it('asks again when the code changes, its last answer standing until then', async () => {
  const { result, unmount } = hook(of('a'));
  await rest();
  line = 9;
  act(() => FakeEvents.at?.say('code-changed'));
  expect(result.current).toMatchObject({ waiting: false, owner: page(1) });
  await rest();
  expect(asked).toEqual(['a', 'a']);
  expect(result.current).toMatchObject({ owner: page(9) });
  unmount();
});
