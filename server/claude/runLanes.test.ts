import { describe, expect, it } from 'vitest';
import { type Lane, nextToStart, runsAtOnce, whyWaiting } from './runLanes.ts';

const lane = (id: string, ...keys: string[]): Lane => ({ id, scope: keys.length ? new Set(keys) : 'whole' });

describe('nextToStart', () => {
  it('starts the first there is with nothing running, whatever it is about', () => {
    expect(nextToStart([lane('a'), lane('b', '/b')], [], 1)).toBe('a');
    expect(nextToStart([], [], 2)).toBeUndefined();
  });

  it('starts nothing beside another where only one may go', () => {
    expect(nextToStart([lane('b', '/b')], [lane('a', '/a')], 1)).toBeUndefined();
  });

  it('starts one about something else, and never a third', () => {
    expect(nextToStart([lane('b', '/b')], [lane('a', '/a')], 2)).toBe('b');
    expect(nextToStart([lane('c', '/c')], [lane('a', '/a'), lane('b', '/b')], 2)).toBeUndefined();
  });

  it('passes over one about the same thing for one that is not', () => {
    expect(nextToStart([lane('b', '/a'), lane('c', '/c')], [lane('a', '/a')], 2)).toBe('c');
  });

  it('starts nothing past a request for the whole project, so it is never starved', () => {
    expect(nextToStart([lane('b'), lane('c', '/c')], [lane('a', '/a')], 2)).toBeUndefined();
  });

  it('keeps two about the same thing in the order they were asked', () => {
    expect(nextToStart([lane('b', '/a'), lane('c', '/a', '/c')], [lane('a', '/a')], 2)).toBeUndefined();
  });

  it('starts nothing beside one about the whole project', () => {
    expect(nextToStart([lane('b', '/b')], [lane('a')], 2)).toBeUndefined();
  });
});

describe('whyWaiting', () => {
  const why = (queued: Lane[], running: Lane[]) => Object.fromEntries(whyWaiting(queued, running, 2));
  const [a, b] = [lane('a', 'page:/a'), lane('b', 'page:/b')];

  it('says what a running one has to do with it, before that two are going', () => {
    const queued = [lane('same', 'page:/a'), lane('other', 'page:/c'), lane('all')];
    expect(why(queued, [a, b])).toEqual({ same: 'page', other: 'full', all: 'whole' });
  });

  it('tells a document, a send and the whole project apart', () => {
    expect(why([lane('x', 'doc:brief')], [lane('a', 'doc:brief')])).toEqual({ x: 'document' });
    expect(why([lane('x', 'edits', 'page:/b')], [lane('a', 'edits', 'page:/a')])).toEqual({ x: 'edits' });
    expect(why([lane('x', 'page:/b')], [lane('a')])).toEqual({ x: 'project' });
  });

  it('is behind another when nothing running is in its way', () => {
    expect(why([lane('all'), lane('c', 'page:/c')], [a])).toEqual({ all: 'whole', c: 'behind' });
  });
});

describe('runsAtOnce', () => {
  it('is two unless one was asked for', () => {
    for (const asked of [undefined, '', ' ', '2']) expect(runsAtOnce(asked), String(asked)).toBe(2);
    for (const asked of ['1', ' 1 ']) expect(runsAtOnce(asked), asked).toBe(1);
  });

  it('takes the nearest it can for a number it can’t have, and is two for what is no number', () => {
    for (const asked of ['0', '-3', '1.5']) expect(runsAtOnce(asked), asked).toBe(1);
    for (const asked of ['3', '22', 'Infinity', 'two', 'NaN']) expect(runsAtOnce(asked), asked).toBe(2);
  });
});
