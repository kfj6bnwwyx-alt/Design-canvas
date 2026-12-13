import { describe, expect, it } from 'vitest';
import { projectImagesOf } from './docImages.ts';

describe('projectImagesOf', () => {
  it('lists the project’s images a document shows, once each, in order, wherever they sit', () => {
    const text = [
      '# Title',
      '![a](docs/a.png) and ![b](./docs/b.jpg)',
      '> ![c](docs/c.webp)',
      '- item ![a again](docs/a.png)',
      '',
      '| x |',
      '| - |',
      '| ![d](docs/d.gif) |',
      '',
      'Note[^1]',
      '',
      '[^1]: ![e](docs/e.avif)',
    ].join('\n');
    expect(projectImagesOf(text)).toEqual(['docs/a.png', 'docs/b.jpg', 'docs/c.webp', 'docs/d.gif', 'docs/e.avif']);
  });

  it('leaves out images from other sites, and paths that are no image of the project', () => {
    expect(
      projectImagesOf('![x](https://example.com/x.png) ![y](../secret.png) ![z](docs/.env) ![w](docs/readme.md)'),
    ).toEqual([]);
  });

  it('reads nothing from a document with no pictures', () => {
    expect(projectImagesOf('Just text.')).toEqual([]);
  });
});
