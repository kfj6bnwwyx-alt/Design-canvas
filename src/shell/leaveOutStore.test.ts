// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { LeaveOutStore } from './leaveOutStore.ts';

const setting = (selectors: string[], problem: string | null = null) => ({ selectors, problem });

it('says what is left out, and tells who listens only when it changes', () => {
  const store = new LeaveOutStore();
  const heard = vi.fn();
  store.subscribe(heard);
  expect(store.selectors()).toEqual([]);
  store.take(setting(['.name']));
  store.take(setting(['.name']));
  expect(store.selectors()).toEqual(['.name']);
  expect(heard).toHaveBeenCalledTimes(1);
  store.take(undefined);
  expect(store.selectors()).toEqual([]);
});

it('leaves everything out while the setting can’t be used, and says why', () => {
  const store = new LeaveOutStore();
  store.take(setting([], '.canvas/private.json isn’t JSON'));
  expect(store.selectors()).toEqual(['*']);
  expect(store.problem()).toContain('isn’t JSON');
  store.take(setting(['.ok', '..name']));
  expect(store.selectors()).toEqual(['*']);
  expect(store.problem()).toContain('“..name”');
  // One that doesn't read as a setting at all is a problem too, never "nothing".
  store.take({ selectors: 'x' });
  expect(store.selectors()).toEqual(['*']);
});

it('reads it again when it changed, and keeps the last where the server doesn’t answer', async () => {
  const answers = [Response.json({ leaveOut: setting(['.a']) }), Response.error()];
  const store = new LeaveOutStore(async () => answers.shift() as Response);
  await store.read();
  expect(store.selectors()).toEqual(['.a']);
  await store.read();
  expect(store.selectors()).toEqual(['.a']);
});
