// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render } from './testRender.ts';
import type { ActivityViewApi } from './useActivityView.ts';
import { useShownActivity } from './useShownActivity.ts';

type Calls = Parameters<typeof useShownActivity>[1];
const quiet: Calls = { shown: true, waiting: 0, error: null, failed: [], unavailable: null };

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
    ['a request ends in an error', { failed: ['t1'] }],
  ] as const) {
    it(`goes back to the conversation when ${what}`, () => {
      const view = follow(quiet);
      view.open();
      view.with(call);
      expect(view.is.open).toBe(false);
    });
  }

  it('goes back when the agent stops being able to run, so why is not covered', () => {
    const view = follow(quiet);
    view.open();
    view.with({ unavailable: 'Codex is not installed' });
    expect(view.is.open).toBe(false);
  });

  it('can be opened where the agent cannot run', () => {
    const view = follow({ ...quiet, unavailable: 'Claude is switched off' });
    view.open();
    view.with({ unavailable: 'Claude is switched off' });
    expect(view.is.open).toBe(true);
  });

  it('an error that already stood does not keep it shut', () => {
    const view = follow({ ...quiet, failed: ['t1'] });
    view.open();
    view.with({ failed: ['t1'] });
    expect(view.is.open).toBe(true);
  });

  // The server keeps only the last turns, so a failed one can drop off as another request is sent.
  it('stays as a failed request drops out of the conversation', () => {
    const view = follow({ ...quiet, failed: ['t1', 't2'] });
    view.open();
    view.with({ failed: ['t2'] });
    expect(view.is.open).toBe(true);
  });

  it('goes back for a new failure that takes an old one’s place', () => {
    const view = follow({ ...quiet, failed: ['t1'] });
    view.open();
    view.with({ failed: ['t2'] });
    expect(view.is.open).toBe(false);
  });
});
