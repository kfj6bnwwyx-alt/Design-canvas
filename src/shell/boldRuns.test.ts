import { describe, expect, it } from 'vitest';
import { boldRuns } from './boldRuns.ts';

describe('boldRuns', () => {
  it('splits around bold', () => {
    expect(boldRuns('- **Compact:** a card')).toEqual([
      { text: '- ', bold: false },
      { text: 'Compact:', bold: true },
      { text: ' a card', bold: false },
    ]);
  });

  it('leaves an unclosed marker as written', () => {
    expect(boldRuns('so **far')).toEqual([{ text: 'so **far', bold: false }]);
  });

  it('has nothing for no text', () => {
    expect(boldRuns('')).toEqual([]);
  });
});
