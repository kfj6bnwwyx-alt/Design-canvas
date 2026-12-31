import { describe, expect, it } from 'vitest';
import { parsePrompt } from '../shared/claude.ts';
import { withSeed } from './askPrefill.ts';

const SEED = 'In the “children” slot of Card, change ';

describe('withSeed', () => {
  it('is the sentence alone in an empty box, or one of only space', () => {
    expect(withSeed('', SEED, undefined)).toBe(SEED);
    expect(withSeed(' \n', SEED, undefined)).toBe(SEED);
  });

  it('goes after what was typed, with a blank line between', () => {
    expect(withSeed('Make it blue', SEED, undefined)).toBe(`Make it blue\n\n${SEED}`);
  });

  it('adds only what is short of a blank line where the text ends in a new line', () => {
    expect(withSeed('Make it blue\n', SEED, undefined)).toBe(`Make it blue\n\n${SEED}`);
    expect(withSeed('Make it blue\n\n', SEED, undefined)).toBe(`Make it blue\n\n${SEED}`);
  });

  it('takes the place of an earlier sentence left as it was', () => {
    expect(withSeed('an earlier one ', SEED, 'an earlier one ')).toBe(SEED);
  });

  it('keeps an earlier sentence the person added to or cut', () => {
    expect(withSeed('an earlier one the title', SEED, 'an earlier one ')).toBe(`an earlier one the title\n\n${SEED}`);
    expect(withSeed('an earlier', SEED, 'an earlier one ')).toBe(`an earlier\n\n${SEED}`);
  });

  it('cuts nothing the person typed at the length a request may have', () => {
    const full = 'a'.repeat(10_000);
    const joined = withSeed(full, SEED, undefined);
    expect(joined.startsWith(full)).toBe(true);
    expect(parsePrompt(joined)).toBe(full);
  });
});
