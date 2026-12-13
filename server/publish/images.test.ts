import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_PUBLISHED_IMAGE,
  MAX_PUBLISHED_IMAGES_BYTES,
  PUBLISHED_IMAGE_FILE,
} from '../../src/shared/publishedImages.ts';
import { publishedImageFile, readDocImages } from './images.ts';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-images-'));
  await fs.mkdir(path.join(root, 'docs'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

const docs = (...texts: string[]) => new Map(texts.map((t, i) => [`d${i}`, t]));
const write = (name: string, bytes: number | Buffer) =>
  fs.writeFile(path.join(root, name), typeof bytes === 'number' ? Buffer.alloc(bytes, 1) : bytes);

describe('publishedImageFile', () => {
  it('is named by the path alone, in the images folder', () => {
    const file = publishedImageFile('docs/shot.png');
    expect(file).toMatch(PUBLISHED_IMAGE_FILE);
    expect(publishedImageFile('docs/shot.png')).toBe(file);
    expect(publishedImageFile('docs/other.png')).not.toBe(file);
  });
});

describe('readDocImages', () => {
  it('copies each image the documents show once, by the path they use', async () => {
    await write('docs/a.png', Buffer.from('png-bytes'));
    const read = await readDocImages(root, docs('![a](docs/a.png)', 'again ![a](./docs/a.png)'));
    expect(read.notices).toEqual([]);
    expect(Object.keys(read.map)).toEqual(['docs/a.png']);
    expect([...read.files.keys()]).toEqual([read.map['docs/a.png']]);
    expect(Buffer.from(read.files.get(read.map['docs/a.png']) as Uint8Array).toString()).toBe('png-bytes');
  });

  it('leaves out an SVG, a missing file and one over the limit, each with a notice', async () => {
    await write('docs/art.svg', 10);
    await write('docs/big.png', MAX_PUBLISHED_IMAGE + 1);
    const read = await readDocImages(root, docs('![](docs/art.svg) ![](docs/gone.png) ![](docs/big.png)'));
    expect(read.map).toEqual({});
    expect(read.notices).toHaveLength(3);
    expect(read.notices[0]).toContain('SVG');
    expect(read.notices[1]).toContain('isn’t there');
    expect(read.notices[2]).toContain('over 2 MB');
  });

  it('leaves out an image that would take the board past its total, and keeps those before it', async () => {
    const each = MAX_PUBLISHED_IMAGE;
    const count = Math.floor(MAX_PUBLISHED_IMAGES_BYTES / each);
    const names = Array.from({ length: count + 1 }, (_, i) => `docs/i${i}.png`);
    for (const name of names) await write(name, each);
    const read = await readDocImages(root, docs(names.map((n) => `![](${n})`).join(' ')));
    expect(Object.keys(read.map)).toEqual(names.slice(0, count));
    expect(read.notices).toHaveLength(1);
    expect(read.notices[0]).toContain(`${names[count]} is left out`);
  });

  it('does not follow a link out of the project', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-outside-'));
    await fs.writeFile(path.join(outside, 'x.png'), 'secret');
    await fs.symlink(path.join(outside, 'x.png'), path.join(root, 'docs', 'link.png'));
    const read = await readDocImages(root, docs('![](docs/link.png)'));
    expect(read.map).toEqual({});
    expect(read.notices[0]).toContain('link.png');
    await fs.rm(outside, { recursive: true, force: true });
  });
});
