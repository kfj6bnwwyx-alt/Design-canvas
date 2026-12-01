// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { takeKeysBack } from './boardKeys.ts';

describe('takeKeysBack', () => {
  it('takes the focus from a framed page back to the board', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.focus();
    expect(document.activeElement).toBe(frame);
    takeKeysBack();
    expect(document.activeElement).not.toBe(frame);
    frame.remove();
  });

  it('leaves the focus alone anywhere else on the board', () => {
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    takeKeysBack();
    expect(document.activeElement).toBe(button);
    button.remove();
  });
});
