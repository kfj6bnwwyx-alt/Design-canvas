// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { cameUpAt, closeMove, moveClosed, notFollowedText, targetFor } from './appMoved.ts';

describe('cameUpAt', () => {
  it('names the port when only the port moved', () => {
    expect(cameUpAt('http://localhost:5173/', 'http://localhost:5174')).toBe('on port 5174, not 5173');
  });

  it('names the host and port when the name changed too', () => {
    expect(cameUpAt('http://localhost:5173/', 'http://[::1]:5174')).toBe('at [::1]:5174, not localhost:5173');
  });

  it('counts a default port as its number', () => {
    expect(cameUpAt('http://localhost/', 'http://localhost:8080')).toBe('on port 8080, not 80');
  });
});

describe('targetFor', () => {
  it("is the address to start the canvas with next time, keeping the target's page", () => {
    expect(targetFor('http://localhost:5173/en/?a=1', 'http://localhost:5174')).toBe('http://localhost:5174/en/?a=1');
  });
});

describe('closing the notice of a move', () => {
  afterEach(() => localStorage.clear());

  it('stays closed for that move, across a reload, and not for the next', () => {
    expect(moveClosed('a')).toBe(false);
    closeMove('a');
    expect(moveClosed('a')).toBe(true);
    expect(moveClosed('b')).toBe(false);
  });
});

describe('notFollowedText', () => {
  it("says why the canvas doesn't follow, and what to do", () => {
    expect(notFollowedText({ address: 'https://localhost:5174/', why: 'protocol' })).toBe(
      "It says it's at https://localhost:5174/, which the canvas doesn't follow: start the canvas with --target https://localhost:5174/.",
    );
    expect(notFollowedText({ address: 'http://localhost:4401/', why: 'canvas' })).toBe(
      "It says it's at http://localhost:4401/, one of the canvas's own ports, so the canvas can't show it from there: give the app another port.",
    );
  });
});
