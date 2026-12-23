import { describe, expect, it } from 'vitest';
import { alsoValues, parseAlso } from './alsoValue.ts';

describe('parseAlso', () => {
  it('reads a name, and a port after the last @', () => {
    expect(parseAlso('api')).toEqual({ script: 'api', port: null });
    expect(parseAlso('api@4000')).toEqual({ script: 'api', port: 4000 });
    expect(parseAlso('dev:api@65535')).toEqual({ script: 'dev:api', port: 65535 });
    expect(parseAlso('db@5432@6000')).toEqual({ script: 'db@5432', port: 6000 });
    expect(parseAlso('build@scope/thing')).toEqual({ script: 'build@scope/thing', port: null });
  });

  it('takes nothing but a port from 1 to 65535 there', () => {
    for (const value of [
      'api@0',
      'api@65536',
      'api@localhost:4000',
      'api@localhost',
      'api@127.0.0.1',
      'api@',
      'api@:40',
    ]) {
      expect(parseAlso(value)).toEqual({ problem: expect.stringContaining('a local port from 1 to 65535') });
    }
  });
});

describe('alsoValues', () => {
  it('gives each script once, with the port any mention of it named', () => {
    expect(alsoValues(['api', 'db@5432', 'api@4000', 'api', 'x@0'])).toEqual([
      { script: 'api', port: 4000 },
      { script: 'db', port: 5432 },
    ]);
  });
});
