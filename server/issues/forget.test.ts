import { describe, expect, it } from 'vitest';
import { forgetAddresses, forgetPulled } from './forget.ts';

describe('forgetAddresses', () => {
  it('takes a number in the repository, or an issue’s address, once each', () => {
    expect(
      forgetAddresses(
        ['12', '#13', 'https://github.com/acme/site/issues/12/', 'https://github.com/o/r/issues/5'],
        'acme/site',
      ),
    ).toEqual({
      urls: [
        'https://github.com/acme/site/issues/12',
        'https://github.com/acme/site/issues/13',
        'https://github.com/o/r/issues/5',
      ],
    });
  });

  it('refuses what is not an issue', () => {
    for (const bad of [
      '',
      '0',
      'twelve',
      'https://github.com/acme/site/pull/12',
      'https://evil.example/acme/site/issues/12',
    ]) {
      expect(forgetAddresses([bad], 'acme/site')).toHaveProperty('problem');
    }
  });
});

describe('forgetPulled', () => {
  const pulled = ['https://github.com/acme/site/issues/12', 'https://github.com/acme/site/issues/14'];

  it('takes the issue off the list, and says which were on it', () => {
    expect(
      forgetPulled(pulled, ['https://github.com/acme/site/issues/12', 'https://github.com/acme/site/issues/99']),
    ).toEqual({
      pulled: ['https://github.com/acme/site/issues/14'],
      forgot: ['https://github.com/acme/site/issues/12'],
    });
  });

  it('finds the issue whatever the casing of the repository in either address', () => {
    const cased = ['https://github.com/Acme/Site/issues/12', 'https://github.com/Acme/Site/issues/14'];
    expect(forgetPulled(cased, ['https://github.com/acme/site/issues/12'])).toEqual({
      pulled: ['https://github.com/Acme/Site/issues/14'],
      forgot: ['https://github.com/Acme/Site/issues/12'],
    });
  });
});
