import { describe, expect, it } from 'vitest';
import { droppedNotice } from './notices.ts';

describe('the notice for formatting taken off', () => {
  it('names each kind once, in a sentence', () => {
    expect(droppedNotice(['bold'])).toMatch(/^Bold was taken off where Markdown can’t hold it/);
    expect(droppedNotice(['bold', 'italic', 'bold'])).toMatch(/^Bold and italic were taken off/);
    expect(droppedNotice(['strike', 'code', 'link'])).toMatch(
      /^Strikethrough, code formatting and a link were taken off/,
    );
  });

  it('says a block was made plain text, as a last resort', () => {
    expect(droppedNotice(['flat'])).toBe(
      'A block Markdown couldn’t hold as it was is now plain text. What you see is what’s saved.',
    );
  });

  it('says a table cell was made one line', () => {
    expect(droppedNotice(['cell'])).toBe(
      'A table cell holds one line in Markdown, so its lines were joined. What you see is what’s saved.',
    );
    expect(droppedNotice(['bold', 'cell'])).toMatch(/^Bold was taken off .*\. A table cell holds one line/);
  });

  it('says HTML was made plain text in a table cell', () => {
    expect(droppedNotice(['html'])).toBe(
      'HTML with a | in it can’t be in a table cell, so it’s now plain text. What you see is what’s saved.',
    );
  });

  it('says a piece kept as written was made text, or kept apart from what follows it', () => {
    expect(droppedNotice(['piece'])).toMatch(/^A piece kept as written .* is now plain text\. What you see/);
    expect(droppedNotice(['apart'])).toMatch(/^A space was put after a reference/);
  });

  it('says a letter was written as HTML so the formatting beside it holds', () => {
    expect(droppedNotice(['coded'])).toBe(
      'Markdown can’t hold formatting up against that letter, so the letter was written as HTML in the file (&#116; for t). It reads as the same letter. What you see is what’s saved.',
    );
  });

  it('says what is shown is what is saved', () => {
    expect(droppedNotice(['link'])).toMatch(/What you see is what’s saved\.$/);
  });
});
