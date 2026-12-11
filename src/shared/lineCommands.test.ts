import { describe, expect, it } from 'vitest';
import { parseDrawLine, parseRemoveLine } from './lineCommands.ts';

describe('parseDrawLine', () => {
  it('keeps the ends and what the line looks like', () => {
    const sent = {
      from: { page: '/cards', device: 'Laptop', selector: 'main > button' },
      to: { page: '/cards/frozen' },
      label: 'Freeze',
      arrow: 'both',
      dash: true,
    };
    expect(parseDrawLine({ ...sent, requestId: 'r1' })).toEqual(sent);
  });

  it('reads an end on a note or a document', () => {
    expect(parseDrawLine({ from: { note: 'n_1' }, to: { doc: 'brief' } })).toEqual({
      from: { note: 'n_1' },
      to: { doc: 'brief' },
    });
  });

  it('drops an arrow or label it does not know, and refuses an end that is nothing', () => {
    expect(parseDrawLine({ from: { page: '/a' }, to: { page: '/b' }, arrow: 'up', label: 4 })).toEqual({
      from: { page: '/a' },
      to: { page: '/b' },
    });
    expect(parseDrawLine({ from: { page: 'https://x.example/' }, to: { page: '/b' } })).toBeNull();
    expect(parseDrawLine({ from: { doc: '../secret' }, to: { page: '/b' } })).toBeNull();
    expect(parseDrawLine({ from: { page: '/a' } })).toBeNull();
  });
});

describe('parseRemoveLine', () => {
  it('takes an id', () => {
    expect(parseRemoveLine({ id: 'c_1', requestId: 'r' })).toEqual({ id: 'c_1' });
    expect(parseRemoveLine({ id: '' })).toBeNull();
    expect(parseRemoveLine(null)).toBeNull();
  });
});
