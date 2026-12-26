import { describe, expect, it } from 'vitest';
import { alsoValues, parseAlso } from './alsoValue.ts';

describe('parseAlso', () => {
  it('reads a name, and a port after the last @', () => {
    expect(parseAlso('api')).toEqual({ script: 'api', port: null, path: null });
    expect(parseAlso('api@4000')).toEqual({ script: 'api', port: 4000, path: null });
    expect(parseAlso('dev:api@65535')).toEqual({ script: 'dev:api', port: 65535, path: null });
    expect(parseAlso('db@5432@6000')).toEqual({ script: 'db@5432', port: 6000, path: null });
    expect(parseAlso('build@scope/thing')).toEqual({ script: 'build@scope/thing', port: null, path: null });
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
      'api@localhost/health',
      'api@localhost:4000/health',
      'api@127.0.0.1:4000/health',
      'api@[::1]:4000/health',
      'api@http://localhost:4000/health',
      'api@/health',
      'api@70000/health',
    ]) {
      expect(parseAlso(value)).toEqual({ problem: expect.stringContaining('a local port from 1 to 65535') });
    }
  });
});

describe('parseAlso with a path', () => {
  it('reads a path after the port', () => {
    expect(parseAlso('api@4000/health')).toEqual({ script: 'api', port: 4000, path: '/health' });
    expect(parseAlso('api@4000/')).toEqual({ script: 'api', port: 4000, path: '/' });
    expect(parseAlso('db@5432@6000/a/b?x=1&y=%20')).toEqual({ script: 'db@5432', port: 6000, path: '/a/b?x=1&y=%20' });
  });

  it('refuses anything but a plain path', () => {
    const long = `/${'a'.repeat(200)}`;
    const paths = [
      '//evil.example',
      '/a@b',
      '/a@5',
      '/a b',
      '/a\n',
      '/a\tb',
      '/a\u0000',
      '/\\evil',
      '/a#b',
      '/é',
      long,
    ];
    for (const path of paths)
      expect(parseAlso(`api@4000${path}`), JSON.stringify(path)).toEqual({
        problem: expect.stringContaining('a path on that port'),
      });
    expect(parseAlso(`api@4000${long.slice(0, 200)}`)).toMatchObject({ port: 4000 });
  });
});

describe('alsoValues', () => {
  it('keeps the path with the port of the mention that gave it', () => {
    expect(alsoValues(['api@4000/health', 'api'])).toEqual([{ script: 'api', port: 4000, path: '/health' }]);
    expect(alsoValues(['api@4000/health', 'api@4001'])).toEqual([{ script: 'api', port: 4001, path: null }]);
  });

  it('gives each script once, with the port any mention of it named', () => {
    expect(alsoValues(['api', 'db@5432', 'api@4000', 'api', 'x@0'])).toEqual([
      { script: 'api', port: 4000, path: null },
      { script: 'db', port: 5432, path: null },
    ]);
  });
});
