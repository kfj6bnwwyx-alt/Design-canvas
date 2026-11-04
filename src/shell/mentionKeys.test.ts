import { describe, expect, it } from 'vitest';
import { mentionKey } from './mentionKeys.ts';

const key = (name: string, command = false) => ({ key: name, metaKey: command, ctrlKey: false });

describe('mentionKey', () => {
  it('moves, picks and closes while the list is open', () => {
    expect(mentionKey(key('ArrowDown'), true)).toEqual({ do: 'move', step: 1 });
    expect(mentionKey(key('ArrowUp'), true)).toEqual({ do: 'move', step: -1 });
    expect(mentionKey(key('Enter'), true)).toEqual({ do: 'pick' });
    expect(mentionKey(key('Tab'), true)).toEqual({ do: 'pick' });
    expect(mentionKey(key('Escape'), true)).toEqual({ do: 'close-list' });
  });

  it('posts with ⌘↵ whether or not the list is open', () => {
    expect(mentionKey(key('Enter', true), true)).toEqual({ do: 'submit' });
    expect(mentionKey(key('Enter', true), false)).toEqual({ do: 'submit' });
  });

  it('leaves the rest to the box when the list is closed', () => {
    expect(mentionKey(key('ArrowDown'), false)).toBeNull();
    expect(mentionKey(key('Enter'), false)).toBeNull();
    expect(mentionKey(key('Tab'), false)).toBeNull();
    expect(mentionKey(key('Escape'), false)).toEqual({ do: 'escape' });
  });
});
