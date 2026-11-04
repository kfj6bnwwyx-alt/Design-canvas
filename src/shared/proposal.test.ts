import { describe, expect, it } from 'vitest';
import { parseProposal } from './proposal.ts';

describe('parseProposal', () => {
  it('keeps well-formed changes and drops the rest', () => {
    expect(
      parseProposal({
        screen: '/',
        name: '  Roomy ',
        changes: [
          { selector: '.a', prop: 'gap', value: '8px' },
          { selector: '.a', prop: 'not-a-prop', value: 'red' },
          { selector: '.a', prop: 'gap', value: 8 },
          { selector: '.b', prop: 'padding-top', value: '24px', breakpoint: 'Tablet' },
        ],
      }),
    ).toEqual({
      screen: '/',
      name: 'Roomy',
      changes: [
        { selector: '.a', prop: 'gap', value: '8px' },
        { selector: '.b', prop: 'padding-top', value: '24px', breakpoint: 'Tablet' },
      ],
    });
  });
  it('rejects a proposal without a name or changes list', () => {
    expect(parseProposal({ screen: '/', name: ' ', changes: [] })).toBeNull();
    expect(parseProposal({ screen: '/', name: 'A' })).toBeNull();
    expect(parseProposal(null)).toBeNull();
  });
});
