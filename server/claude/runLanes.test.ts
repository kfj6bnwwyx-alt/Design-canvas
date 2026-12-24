import { describe, expect, it } from 'vitest';
import { type Lane, nextToStart, runsAtOnce } from './runLanes.ts';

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

describe('runsAtOnce', () => {
  it('is one unless it is exactly two that was asked for', () => {
    expect(runsAtOnce('2')).toBe(2);
    for (const asked of [undefined, '', '1', '3', 'two', '22']) expect(runsAtOnce(asked)).toBe(1);
  });
});
