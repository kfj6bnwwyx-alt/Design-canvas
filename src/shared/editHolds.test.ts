import { describe, expect, it } from 'vitest';
import { holdOn, parseHolds } from './editHolds.ts';

describe('the holds the server tells of', () => {
  it('keeps only the well-formed ones, with nothing but who and until when', () => {
    const data = {
      e_1: { by: 'run', until: 5, id: 'secret' },
      e_2: { by: 'them', until: 5 },
      'no id': { by: 'run', until: 5 },
    };
    expect(parseHolds(data)).toEqual({ e_1: { by: 'run', until: 5 } });
    expect(parseHolds('x')).toEqual({});
  });

  it('stands until its time', () => {
    const holds = parseHolds({ e_1: { by: 'session', until: 10 } });
    expect(holdOn(holds, 'e_1', 9)).toBeDefined();
    expect(holdOn(holds, 'e_1', 10)).toBeUndefined();
  });
});
