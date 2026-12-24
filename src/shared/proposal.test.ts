import { describe, expect, it } from 'vitest';
import { parseProposal, parseScreenRequest } from './proposal.ts';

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

describe('parseScreenRequest', () => {
  it('keeps that no size was named', () => {
    expect(parseScreenRequest({ page: '/', anySize: true })?.anySize).toBe(true);
    expect(parseScreenRequest({ page: '/', anySize: 'yes' })?.anySize).toBeUndefined();
  });

  it('keeps a height, within what a screen can be', () => {
    const at = (height: unknown) => parseScreenRequest({ page: '/', height })?.height;
    expect(at(640)).toBe(640);
    expect(at(640.4)).toBe(640);
    expect(at(10)).toBe(200);
    expect(at(1e9)).toBe(20_000);
    for (const none of [undefined, 'tall', 0, -5, Number.NaN]) expect(at(none)).toBeUndefined();
  });
});
