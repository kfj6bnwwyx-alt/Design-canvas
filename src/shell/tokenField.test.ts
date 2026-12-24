import { describe, expect, it } from 'vitest';
import {
  fromToken,
  partOfFont,
  replacesLabel,
  replacesToken,
  tokenEntry,
  tokenTitle,
  typedChoice,
  unreadFields,
} from './tokenField.ts';

describe('typedChoice', () => {
  const names = ['--card-pad', '--gap'];

  it('is the page’s token a person typed, by name or as a var()', () => {
    expect(typedChoice('--card-pad', names)).toBe('--card-pad');
    expect(typedChoice(' var(--gap) ', names)).toBe('--gap');
  });

  it('is nothing for a name the page does not have, or for a value', () => {
    expect(typedChoice('--missing', names)).toBeNull();
    expect(typedChoice('var(--missing)', names)).toBeNull();
    expect(typedChoice('16', names)).toBeNull();
    expect(typedChoice('', names)).toBeNull();
    expect(typedChoice('--card-pad', [])).toBeNull();
  });

  it('is nothing for a var() with a fallback or a calc()', () => {
    expect(typedChoice('var(--gap, 4px)', names)).toBeNull();
    expect(typedChoice('calc(var(--gap) * 2)', names)).toBeNull();
  });
});

describe('tokenEntry', () => {
  const names = ['--gap'];

  it('is the token’s name for one of the page’s, null for one that is not, and nothing for a value', () => {
    expect(tokenEntry('--gap', names)).toBe('--gap');
    expect(tokenEntry('var(--gap)', names)).toBe('--gap');
    expect(tokenEntry('--nope', names)).toBeNull();
    expect(tokenEntry('var(--nope)', names)).toBeNull();
    expect(tokenEntry('16', names)).toBeUndefined();
    expect(tokenEntry('1.5rem', names)).toBeUndefined();
    expect(tokenEntry('', names)).toBeUndefined();
  });
});

describe('what a field says of a token', () => {
  it('says where a value comes from, beside the value it has', () => {
    expect(fromToken('--surface')).toBe('from --surface');
    expect(tokenTitle('background-color', '#feffee', '--surface')).toBe('background-color: #feffee, from --surface');
    expect(tokenTitle('background-color', '#feffee', undefined)).toBe('background-color: #feffee');
  });

  it('warns of a literal that takes a token’s place, in its own words', () => {
    expect(replacesLabel('--surface')).toBe('Replaces the token --surface');
    expect(replacesToken('--surface')).toMatch(/^Replaces the token --surface/);
  });
});

describe('partOfFont', () => {
  it('warns on a changed field of a type that is one whole font token', () => {
    expect(partOfFont('font-size', true, '--font-body')).toContain('Replaces part of the token --font-body');
    expect(partOfFont('line-height', true, '--font-body')).toBeDefined();
  });
  it('says nothing for an unchanged field, another prop, or no token', () => {
    expect(partOfFont('font-size', false, '--font-body')).toBeUndefined();
    expect(partOfFont('padding-top', true, '--font-body')).toBeUndefined();
    expect(partOfFont('font-size', true, undefined)).toBeUndefined();
  });
});

describe('unreadFields', () => {
  it('says a field may not name its token, naming the hosts, and nothing when every sheet was read', () => {
    expect(unreadFields([])).toBeNull();
    expect(unreadFields(['cdn.test'])).toBe(
      'Can’t read a stylesheet from cdn.test, so a field may not name the token its value comes from. The Tokens panel says how to let it be read.',
    );
    expect(unreadFields(['a.test', 'b.test'])).toContain('stylesheets from a.test, b.test');
  });
});
