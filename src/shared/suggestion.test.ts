import { describe, expect, it } from 'vitest';
import { MAX_SUGGESTED_CHANGES, parseSuggestion } from './suggestion.ts';

const valid = {
  thread: 't_1',
  page: '/orders',
  selector: '.card > .header',
  text: 'Recent orders',
  html: '<div>Recent orders</div>',
  changes: [{ prop: 'padding-top', value: '16px' }],
};

describe('parseSuggestion', () => {
  it('keeps a well-formed suggestion and only its valid changes', () => {
    expect(parseSuggestion(valid)).toEqual(valid);
    const mixed = { ...valid, changes: [...valid.changes, { prop: 'not-a-prop', value: 'red' }, { prop: 'gap' }] };
    expect(parseSuggestion(mixed)?.changes).toEqual(valid.changes);
    const many = { ...valid, changes: Array.from({ length: 50 }, () => valid.changes[0]) };
    expect(parseSuggestion(many)?.changes).toHaveLength(MAX_SUGGESTED_CHANGES);
  });

  it('refuses anything that is not one', () => {
    expect(parseSuggestion(null)).toBeNull();
    expect(parseSuggestion({ ...valid, page: 'https://evil.example/' })).toBeNull();
    expect(parseSuggestion({ ...valid, selector: '' })).toBeNull();
    expect(parseSuggestion({ ...valid, changes: [{ prop: 'not-a-prop', value: 'red' }] })).toBeNull();
  });
});
