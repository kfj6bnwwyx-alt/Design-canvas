import { describe, expect, it } from 'vitest';
import { SAY_AFTER, saveNotice } from './saveNotice.ts';

describe('saveNotice', () => {
  it('says nothing for no failure or a single blip', () => {
    expect(saveNotice(0, true, true)).toBeNull();
    expect(saveNotice(SAY_AFTER - 1, true, true)).toBeNull();
  });

  it('says the board is not being saved, and tried again, from the second failure in a row', () => {
    const text = saveNotice(SAY_AFTER, true, true);
    expect(text).toContain("isn't being saved to the project");
    expect(text).toContain('trying again');
    expect(saveNotice(SAY_AFTER + 5, true, true)).toBe(text);
  });

  it('says nothing once no save is wanted, however many failed before', () => {
    expect(saveNotice(SAY_AFTER + 3, true, false)).toBeNull();
    expect(saveNotice(SAY_AFTER + 3, false, false)).toBeNull();
  });

  it('says the changes are kept in the browser only when storage took them', () => {
    expect(saveNotice(2, true, true)).toContain('kept in this browser');
    expect(saveNotice(2, false, true)).not.toContain('kept in this browser');
    expect(saveNotice(2, false, true)).toContain("can't keep them");
  });
});
