import { describe, expect, it } from 'vitest';
import { boardOrigins, isBoardOrigin } from './boardOrigin.ts';

const PAGE = 'https://boards.example/team/drafts/home.html';

describe('boardOrigins', () => {
  it('reads origins, space-separated, with or without a trailing slash', () => {
    expect(boardOrigins('https://someone.github.io', PAGE)).toEqual(['https://someone.github.io']);
    expect(boardOrigins(' https://a.example/  http://localhost:8080\n', PAGE)).toEqual([
      'https://a.example',
      'http://localhost:8080',
    ]);
  });

  it('reads self as the origin of the page’s own address', () => {
    expect(boardOrigins('self', PAGE)).toEqual(['https://boards.example']);
    expect(boardOrigins('self https://other.example', 'http://localhost:5000/x.html')).toEqual([
      'http://localhost:5000',
      'https://other.example',
    ]);
  });

  it('switches nothing on for a page with no origin of its own', () => {
    expect(boardOrigins('self', 'file:///Users/me/draft.html')).toBeNull();
    expect(boardOrigins('self', 'about:srcdoc')).toBeNull();
    expect(boardOrigins('self', 'not a url')).toBeNull();
  });

  it('switches nothing on when missing or empty', () => {
    expect(boardOrigins(null, PAGE)).toBeNull();
    expect(boardOrigins(undefined, PAGE)).toBeNull();
    expect(boardOrigins('', PAGE)).toBeNull();
    expect(boardOrigins('   ', PAGE)).toBeNull();
  });

  it('switches nothing on when anything in it is not an origin, valid ones beside it or not', () => {
    for (const bad of [
      '*',
      'null',
      'someone.github.io',
      'https://someone.github.io/board',
      'https://someone.github.io/?x=1',
      'https://someone.github.io/#x',
      'https://user:pw@someone.github.io',
      'javascript:alert(1)',
      'data:text/html,hi',
      'ftp://files.example',
      'SELF',
      'https://a.example *',
      'self https://a.example/path',
    ]) {
      expect(boardOrigins(bad, PAGE), bad).toBeNull();
    }
  });

  it('writes an origin as the browser does, so another spelling of it still matches', () => {
    expect(boardOrigins('https://A.example:443', PAGE)).toEqual(['https://a.example']);
  });
});

describe('isBoardOrigin', () => {
  const boards = ['https://a.example', 'http://localhost:5000'];

  it('matches exactly one of the boards named', () => {
    expect(isBoardOrigin('https://a.example', boards)).toBe(true);
    expect(isBoardOrigin('http://localhost:5000', boards)).toBe(true);
    expect(isBoardOrigin('http://a.example', boards)).toBe(false);
    expect(isBoardOrigin('http://localhost:5001', boards)).toBe(false);
    expect(isBoardOrigin('https://a.example.evil', boards)).toBe(false);
  });

  it('never matches an opaque origin, even if one slipped into the list', () => {
    expect(isBoardOrigin('null', ['null'])).toBe(false);
  });
});
