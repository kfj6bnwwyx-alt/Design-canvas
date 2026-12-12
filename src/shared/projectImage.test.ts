import { describe, expect, it } from 'vitest';
import { type MdBlock, parseDocument, parseMarkdown } from './markdown.ts';
import { imageTypeOf, projectImagePath, projectImageUrl } from './projectImage.ts';

describe('the path of an image in the project', () => {
  it.each([
    ['shot.png', 'shot.png'],
    ['./docs/shot.png', 'docs/shot.png'],
    ['/docs/a/b.JPG', 'docs/a/b.JPG'],
    ['my%20pic.webp', 'my pic.webp'],
    ['.canvas/docs/one.svg', '.canvas/docs/one.svg'],
  ])('keeps %s as %s', (raw, path) => {
    expect(projectImagePath(raw)).toBe(path);
  });

  it.each([
    '',
    'notes.txt',
    'shot',
    '../shot.png',
    'a/../b.png',
    'a/./b.png',
    '//host/shot.png',
    'https://x.test/a.png',
    'file:///etc/a.png',
    'data:image/png;base64,AAAA',
    'a\\b.png',
    'shot.png?x=1',
    'shot.png#top',
    '.env.png',
    '.git/a.png',
    'a/.ssh/b.png',
    'secrets/a.png',
    'my-token.png',
    'credentials.png',
    '.env/a.png',
    'a\u0000b.png',
    '%00.png',
    '%E0%A4%A.png',
    'a/%2e%2e/b.png',
    'a/b.png.',
  ])('refuses %j', (raw) => {
    expect(projectImagePath(raw)).toBeNull();
  });

  it('is bounded', () => {
    expect(projectImagePath(`${'a/'.repeat(13)}b.png`)).toBeNull();
    expect(projectImagePath(`${'a'.repeat(300)}.png`)).toBeNull();
  });

  it('says what an image is served as, and where from', () => {
    expect(imageTypeOf('a/b.JPEG')).toBe('image/jpeg');
    expect(imageTypeOf('a.svg')).toBe('image/svg+xml');
    expect(projectImageUrl('a b/c.png')).toBe('/__canvas/api/project-image?path=a%20b%2Fc.png');
  });
});

const imagesOf = (blocks: MdBlock[]) =>
  blocks.flatMap((b) => (b.t === 'paragraph' ? b.children.filter((c) => c.t === 'image') : []));

describe('images in a document', () => {
  it('keep a path in the project when the document is shown', () => {
    expect(imagesOf(parseDocument('![a shot](./docs/shot.png)'))).toEqual([
      { t: 'image', src: 'docs/shot.png', alt: 'a shot' },
    ]);
    expect(imagesOf(parseDocument('![x][r]\n\n[r]: img/x.gif'))).toEqual([{ t: 'image', src: 'img/x.gif', alt: 'x' }]);
  });

  it('show the alt text of a path that is not an image of the project', () => {
    expect(imagesOf(parseDocument('![a](../secret.png) ![b](notes.txt) ![c](.env)'))).toEqual([]);
  });

  it('leave what the editor reads as it was: alt text', () => {
    expect(imagesOf(parseMarkdown('![a shot](docs/shot.png)'))).toEqual([]);
  });

  it('keep another site’s image as before', () => {
    expect(imagesOf(parseDocument('![p](https://x.test/p.png)'))).toEqual([
      { t: 'image', src: 'https://x.test/p.png', alt: 'p' },
    ]);
  });
});
