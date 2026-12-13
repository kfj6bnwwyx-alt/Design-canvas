import { describe, expect, it } from 'vitest';
import { MAX_PUBLISHED_IMAGES, parsePublishedImages, publishableExtension } from './publishedImages.ts';

const FILE = 'images/0123456789abcdef.png';

describe('publishableExtension', () => {
  it('is the extension of a bitmap image, and nothing for an SVG or anything else', () => {
    expect(publishableExtension('docs/a.PNG')).toBe('png');
    expect(publishableExtension('a.avif')).toBe('avif');
    expect(publishableExtension('docs/a.svg')).toBeNull();
    expect(publishableExtension('docs/a.html')).toBeNull();
  });
});

describe('parsePublishedImages', () => {
  it('keeps a path a document could use, to a file only the publisher writes', () => {
    expect(parsePublishedImages({ 'docs/a.png': FILE, '.canvas/docs/b.jpg': 'images/fedcba9876543210.jpg' })).toEqual({
      'docs/a.png': FILE,
      '.canvas/docs/b.jpg': 'images/fedcba9876543210.jpg',
    });
  });

  it('drops what could reach elsewhere: another path or file, an address, an SVG, a path that is no image of the project', () => {
    expect(
      parsePublishedImages({
        'docs/a.png': 'drafts/home.html',
        'docs/b.png': 'https://evil.example/x.png',
        'docs/c.png': '../images/0123456789abcdef.png',
        'docs/d.svg': 'images/0123456789abcdef.png',
        '../e.png': FILE,
        'docs/.env.png': FILE,
        'docs/f.png': 7,
      }),
    ).toEqual({});
  });

  it('reads nothing from what is not an object, and stops at the most a board carries', () => {
    expect(parsePublishedImages(null)).toEqual({});
    expect(parsePublishedImages([FILE])).toEqual({});
    const many = Object.fromEntries(Array.from({ length: MAX_PUBLISHED_IMAGES + 10 }, (_, i) => [`d/${i}.png`, FILE]));
    expect(Object.keys(parsePublishedImages(many))).toHaveLength(MAX_PUBLISHED_IMAGES);
  });
});
