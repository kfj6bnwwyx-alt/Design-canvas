// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { ShellMessage } from './protocol.ts';
import { isReadingMessage } from './viewMessages.ts';

const msg = (type: string) => ({ type }) as unknown as ShellMessage;

describe('isReadingMessage', () => {
  it('takes pointing, selecting, pins, sizing, motion, the board being wheeled and its choice of the screen', () => {
    for (const type of [
      'set-mode',
      'select',
      'select-parent',
      'select-child',
      'deselect',
      'track-pins',
      'fit-height',
      'set-motion',
      'board-wheel',
      'set-focus',
    ]) {
      expect(isReadingMessage(msg(type)), type).toBe(true);
    }
  });

  it('refuses everything that changes the page or reads it for anything else', () => {
    for (const type of [
      'set-style',
      'reset',
      'set-theme',
      'measure',
      'describe',
      'working',
      'busy',
      'pin-window',
      'welcome',
      'check-styles',
      'probe-classes',
    ]) {
      expect(isReadingMessage(msg(type)), type).toBe(false);
    }
  });

  it("the inspector that only reads takes none of the tree's messages", () => {
    for (const type of ['read-tree', 'follow-tree', 'point-to']) {
      expect(isReadingMessage(msg(type)), type).toBe(false);
      expect(isReadingMessage(msg(type), true), type).toBe(false);
    }
  });

  it('refuses a message type it has never heard of', () => {
    expect(isReadingMessage(msg('set-text'))).toBe(false);
    expect(isReadingMessage(msg('__proto__'))).toBe(false);
  });

  it("takes press-at from a last-seen snapshot's inspector only, never a published draft's or a site's", () => {
    expect(isReadingMessage(msg('press-at'), true)).toBe(true);
    expect(isReadingMessage(msg('press-at'), false)).toBe(false);
    expect(isReadingMessage(msg('press-at'))).toBe(false);
  });

  it("takes link-at from a last-seen snapshot's inspector only", () => {
    expect(isReadingMessage(msg('link-at'), true)).toBe(true);
    expect(isReadingMessage(msg('link-at'), false)).toBe(false);
    expect(isReadingMessage(msg('link-at'))).toBe(false);
  });

  it('never reads out what is alike: that is for a component, which only the live page is asked of', () => {
    expect(isReadingMessage(msg('read-matches'), true)).toBe(false);
  });

  it("takes show-similar from a last-seen snapshot's inspector only: a published board has no such control", () => {
    expect(isReadingMessage(msg('show-similar'), true)).toBe(true);
    expect(isReadingMessage(msg('show-similar'))).toBe(false);
  });

  it('never takes describe-at, whatever the page', () => {
    expect(isReadingMessage(msg('describe-at'), true)).toBe(false);
  });
});

it('takes what the project leaves out for a last-seen page only: a published draft has it left out already', () => {
  expect(isReadingMessage(msg('leave-out'), true)).toBe(true);
  expect(isReadingMessage(msg('leave-out'))).toBe(false);
});
