import { describe, expect, it } from 'vitest';
import { SAY_AFTER, saveNotice } from './saveNotice.ts';

describe('saveNotice', () => {
  it('says nothing for no failure or a single blip', () => {
    expect(saveNotice(0, true)).toBeNull();
    expect(saveNotice(SAY_AFTER - 1, true)).toBeNull();
  });

  it('says the board is not being saved, and tried again, from the second failure in a row', () => {
    const text = saveNotice(SAY_AFTER, true);
    expect(text).toContain("isn't being saved to the project");
    expect(text).toContain('trying again');
    expect(saveNotice(SAY_AFTER + 5, true)).toBe(text);
  });

  it('says the changes are kept in the browser only when storage took them', () => {
    expect(saveNotice(2, true)).toContain('kept in this browser');
    expect(saveNotice(2, false)).not.toContain('kept in this browser');
    expect(saveNotice(2, false)).toContain("can't keep them");
  });
});
