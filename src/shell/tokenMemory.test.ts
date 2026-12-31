import { describe, expect, it } from 'vitest';
import { TokenMemory } from './tokenMemory.ts';

describe('TokenMemory', () => {
  it('knows a token a page reported, by page, so another page, never read, does not', () => {
    const m = new TokenMemory();
    m.note('/', ['--brand']);
    expect(m.has('/', '--brand')).toBe(true);
    expect(m.has('/other', '--brand')).toBe(false);
    expect(m.has('/', '--gap')).toBe(false);
  });

  it('says whether a report told it something new', () => {
    const m = new TokenMemory();
    expect(m.note('/', ['--a'])).toBe(true);
    expect(m.note('/', ['--a'])).toBe(false);
    expect(m.note('/', ['--a', '--b'])).toBe(true);
    expect(m.note('/', [])).toBe(false);
  });

  it('knows a page once it has reported, with tokens or none, and takes its first report as news', () => {
    const m = new TokenMemory();
    expect(m.knows('/bare')).toBe(false);
    expect(m.note('/bare', [])).toBe(true);
    expect(m.knows('/bare')).toBe(true);
    expect(m.note('/bare', [])).toBe(false);
  });

  it('takes a plain #anchor for the same page and a #/route for its own', () => {
    const m = new TokenMemory();
    m.note('/page#top', ['--a']);
    expect(m.has('/page', '--a')).toBe(true);
    expect(m.has('/#/x', '--a')).toBe(false);
  });

  it('counts a page that was asked and never answered as having had its say, without knowing it or any token', () => {
    const m = new TokenMemory();
    expect(m.heard('/mute')).toBe(false);
    expect(m.silent('/mute')).toBe(true);
    expect(m.silent('/mute')).toBe(false);
    expect(m.heard('/mute')).toBe(true);
    expect(m.knows('/mute')).toBe(false);
    expect(m.has('/mute', '--brand')).toBe(false);
    expect(m.note('/mute', ['--brand'])).toBe(true);
    expect(m.knows('/mute')).toBe(true);
  });

  it('keeps a token a page once had, which Claude may since have renamed', () => {
    const m = new TokenMemory();
    m.note('/', ['--old']);
    m.note('/', ['--new']);
    expect(m.has('/', '--old')).toBe(true);
  });
});

describe('what a page is said to declare', () => {
  it('is anything while the page hasn’t been read, then what it was seen to', () => {
    const memory = new TokenMemory();
    expect(memory.declares('/a', '--x')).toBe(true);
    memory.note('/a', ['--y']);
    expect(memory.declares('/a', '--x')).toBe(false);
    expect(memory.declares('/a', '--y')).toBe(true);
  });

  it('is anything where the list was cut, until a read gets the whole of it', () => {
    const memory = new TokenMemory();
    memory.note('/a', ['--y']);
    expect(memory.note('/a', ['--y'], true)).toBe(true);
    expect(memory.declares('/a', '--x')).toBe(true);
    expect(memory.note('/a', ['--y'])).toBe(true);
    expect(memory.declares('/a', '--x')).toBe(false);
  });
});
