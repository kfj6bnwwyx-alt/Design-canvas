import { describe, expect, it } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import type { FrameModel } from './board.ts';
import { workingOn, workingScreens } from './working.ts';

const turn = (over: Partial<Turn>): Turn => ({ id: 't', prompt: 'x', status: 'running', parts: [], ...over });
const frame = (id: string, path: string) => ({ id, path }) as FrameModel;

describe('workingOn', () => {
  it('is what the run in progress was asked about', () => {
    expect(workingOn([turn({ page: '/a', selector: '.x' })], null)).toEqual([{ page: '/a', selector: '.x' }]);
    expect(workingOn([turn({ page: '/a' })], null)).toEqual([{ page: '/a' }]);
  });

  it('is nothing for a run that is waiting or over', () => {
    expect(workingOn([turn({ page: '/a', status: 'queued' }), turn({ page: '/b', status: 'done' })], null)).toEqual([]);
  });

  it("doesn't lose the element to the status saying the same page", () => {
    const status = { text: 'Working on it', page: '/a' };
    expect(workingOn([turn({ page: '/a', selector: '.x' })], status)).toEqual([{ page: '/a', selector: '.x' }]);
  });

  it('adds a page the status says, for a run that has moved on or a connected session', () => {
    const status = { text: 'Looking', page: '/b' };
    expect(workingOn([turn({ page: '/a' })], status)).toEqual([{ page: '/a' }, { page: '/b' }]);
    expect(workingOn([], status)).toEqual([{ page: '/b' }]);
  });

  it('takes the element the status names, and the run page without one gains it', () => {
    const status = { text: 'Looking', page: '/b', selector: '.y' };
    expect(workingOn([], status)).toEqual([{ page: '/b', selector: '.y' }]);
    expect(workingOn([turn({ page: '/b' })], status)).toEqual([{ page: '/b', selector: '.y' }]);
    expect(workingOn([turn({ page: '/b', selector: '.x' })], status)).toEqual([{ page: '/b', selector: '.x' }]);
  });

  it('is nothing with no page to show it on', () => {
    expect(workingOn([turn({})], { text: 'Thinking' })).toEqual([]);
  });
});

describe('workingScreens', () => {
  const frames = [frame('a', '/a'), frame('a2', '/a?x=1'), frame('b', '/b')];

  it('marks every screen of the page, each with its element', () => {
    expect(workingScreens([{ page: '/a', selector: '.x' }], frames)).toMatchObject({ a: '.x' });
    expect(workingScreens([{ page: '/a', selector: '.x' }], frames).b).toBeUndefined();
  });

  it('marks the whole screen with no element', () => {
    expect(workingScreens([{ page: '/b' }], frames)).toEqual({ b: null });
  });

  it('is empty with nothing going on', () => {
    expect(workingScreens([], frames)).toEqual({});
  });
});
