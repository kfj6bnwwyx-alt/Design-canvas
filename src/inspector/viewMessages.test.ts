// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { isReadingMessage } from './viewMessages.ts';

const msg = (type: string) => ({ type }) as unknown as ShellMessage;

describe('isReadingMessage', () => {
  it('takes pointing, selecting, pins, sizing, motion and the board being wheeled', () => {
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
      'pin-window',
      'welcome',
      'set-focus',
    ]) {
      expect(isReadingMessage(msg(type)), type).toBe(false);
    }
  });

  it('refuses a message type it has never heard of', () => {
    expect(isReadingMessage(msg('set-text'))).toBe(false);
    expect(isReadingMessage(msg('__proto__'))).toBe(false);
  });
});
