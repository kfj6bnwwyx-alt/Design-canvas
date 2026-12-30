// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render } from './testRender.ts';
import type { ActivityViewApi } from './useActivityView.ts';
import { useShownActivity } from './useShownActivity.ts';

type Calls = Parameters<typeof useShownActivity>[1];
const quiet: Calls = { shown: true, waiting: 0, error: null, failed: 0 };

let done = () => {};
afterEach(() => done());

const seen = { count: 0 };
const see = () => {
  seen.count += 1;
};
const is = { open: false, setOpen: (_open: boolean) => {} };

/** A view that only keeps whether it's open, with the calls on the person given from outside. */
function Host({ calls }: { calls: Calls }) {
  const [open, setOpen] = useState(false);
  Object.assign(is, { open, setOpen });
  useShownActivity({ open, setOpen, see } as unknown as ActivityViewApi, calls);
  return null;
}

function follow(calls: Calls) {
  seen.count = 0;
  const view = render(createElement(Host, { calls }));
  done = view.unmount;
  return {
    is,
    seen,
    open: () => act(() => is.setOpen(true)),
    with: (next: Partial<Calls>) => view.rerender(createElement(Host, { calls: { ...quiet, ...next } })),
  };
}

describe('useShownActivity', () => {
  it('counts the list as seen only while it is on screen', () => {
    const view = follow({ ...quiet, shown: false });
    view.open();
    expect(view.seen.count).toBe(0);
    view.with({ shown: true });
    expect(view.seen.count).toBe(1);
  });

  it('stays chosen as the panel closes and opens', () => {
    const view = follow(quiet);
    view.open();
    view.with({ shown: false });
    view.with({});
    expect(view.is.open).toBe(true);
  });

  for (const [what, call] of [
    ['a yes or a question waits', { waiting: 1 }],
    ['something goes wrong', { error: 'no' }],
    ['a request ends in an error', { failed: 1 }],
  ] as const) {
    it(`goes back to the conversation when ${what}`, () => {
      const view = follow(quiet);
      view.open();
      view.with(call);
      expect(view.is.open).toBe(false);
    });
  }

  it('an error that already stood does not keep it shut', () => {
    const view = follow({ ...quiet, failed: 1 });
    view.open();
    view.with({ failed: 1 });
    expect(view.is.open).toBe(true);
  });
});
