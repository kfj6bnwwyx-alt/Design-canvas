import { describe, expect, it } from 'vitest';
import { dateText, publishedText, recordedText, savedText } from './dateText.ts';

describe('dateText', () => {
  it('prints a date', () => {
    expect(dateText('2026-12-01T12:00:00Z', 'en-US', 'UTC')).toBe('Dec 1, 2026');
  });

  it('prints nothing for what is not a time', () => {
    expect(dateText('')).toBe('');
    expect(dateText('last tuesday')).toBe('');
  });

  it('words the published line and the saved caption', () => {
    expect(publishedText('2026-12-01T12:00:00Z', 'en-US', 'UTC')).toBe('Published Dec 1, 2026');
    expect(publishedText('')).toBe('');
    expect(savedText('2026-12-01T12:00:00Z', 'en-US', 'UTC')).toBe('Saved Dec 1, 2026');
    expect(savedText('???')).toBe('Saved picture');
  });

  it('says a picture’s values were saved, with the date when there is one', () => {
    expect(recordedText('2026-12-01T12:00:00Z', 'en-US', 'UTC')).toBe(
      'Values saved when the picture was taken, Dec 1, 2026. They are not live.',
    );
    expect(recordedText('???')).toBe('Values saved when the picture was taken. They are not live.');
  });
});
