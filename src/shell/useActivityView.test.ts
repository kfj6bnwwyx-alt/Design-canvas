// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../shared/activity.ts';
import { renderHook } from './testRender.ts';
import { useActivityView } from './useActivityView.ts';

const KEY = 'canvas:activity:p';
const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, s)).toISOString();
const event = (s: number): ActivityEvent => ({
  at: at(s),
  who: { kind: 'person', name: 'A' },
  event: 'sent',
  page: '/',
  selector: 'h1',
  text: '',
  changes: '',
});

const events = [event(1), event(2)];
let done = () => {};
beforeEach(() => localStorage.setItem(KEY, JSON.stringify({ open: true, seenAt: at(1), clearedAt: null })));
afterEach(() => {
  done();
  localStorage.clear();
});

function view() {
  const hook = renderHook(() => useActivityView('p', events));
  done = hook.unmount;
  return hook.result;
}

describe('useActivityView', () => {
  it('starts on the conversation whatever was saved, and keeps what was seen', () => {
    const result = view();
    expect(result.current.open).toBe(false);
    expect(result.current.unseen).toBe(1);
  });

  it('open is not seen: the list has to show', () => {
    const result = view();
    act(() => result.current.setOpen(true));
    expect(result.current.unseen).toBe(1);
    act(() => result.current.see());
    expect(result.current.unseen).toBe(0);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toStrictEqual({ seenAt: at(2), clearedAt: null });
  });
});
