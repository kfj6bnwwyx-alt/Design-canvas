import { describe, expect, it } from 'vitest';
import { publishedImageUrl } from './publishedImages.ts';

describe('publishedImageUrl', () => {
  const urlOf = publishedImageUrl({ 'docs/shot.png': 'images/0123456789abcdef.png' });

  it('is the file beside the board for a path it copied', () => {
    expect(urlOf('docs/shot.png')).toBe('images/0123456789abcdef.png');
  });

  it('is nothing for another path, however it is spelled', () => {
    expect(urlOf('docs/other.png')).toBe('');
    expect(urlOf('__proto__')).toBe('');
    expect(urlOf('constructor')).toBe('');
  });

  it('is nothing at all for a board that carries no images', () => {
    expect(publishedImageUrl()('docs/shot.png')).toBe('');
  });
});
