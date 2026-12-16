import { describe, expect, it } from 'vitest';
import { markAfter, readFrom, SINCE_MARGIN_MS } from './since.ts';

const T = '2026-12-10T10:00:00Z';

describe('where a pull reads from', () => {
  it('is the mark of this repository minus ten minutes', () => {
    expect(SINCE_MARGIN_MS).toBe(10 * 60_000);
    expect(readFrom({ 'acme/site': T }, 'acme/site')).toBe('2026-12-10T09:50:00Z');
    expect(readFrom({ 'acme/site': T }, 'Acme/Site')).toBe('2026-12-10T09:50:00Z');
  });

  it('is nothing for another repository, or a mark that is not a time', () => {
    expect(readFrom({ 'acme/site': T }, 'other/site')).toBeUndefined();
    expect(readFrom({ 'acme/site': 'soon' }, 'acme/site')).toBeUndefined();
    expect(readFrom({}, 'acme/site')).toBeUndefined();
  });
});

describe('the mark after a pull', () => {
  const issues = [{ updatedAt: '2026-12-01T00:00:00Z' }, { updatedAt: T }];

  it('is the newest update seen, kept under the repository in lower case, beside the others', () => {
    expect(markAfter({ 'x/y': '2026-01-01T00:00:00Z' }, 'Acme/Site', issues, true)).toEqual({
      'x/y': '2026-01-01T00:00:00Z',
      'acme/site': T,
    });
  });

  it('never goes back, and stays when nothing was read', () => {
    expect(markAfter({ 'acme/site': '2027-01-01T00:00:00Z' }, 'acme/site', issues, true)).toEqual({
      'acme/site': '2027-01-01T00:00:00Z',
    });
    expect(markAfter({ 'acme/site': T }, 'acme/site', [], true)).toEqual({ 'acme/site': T });
  });

  it('does not move when the pull was incomplete or stopped short, and is not made from nothing', () => {
    expect(markAfter({}, 'acme/site', issues, false)).toEqual({});
    expect(markAfter({}, 'acme/site', [], true)).toEqual({});
    expect(markAfter({}, 'acme/site', [{ updatedAt: undefined }], true)).toEqual({});
  });
});
