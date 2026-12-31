import { describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { EditPictures, MAX_PICTURE_BYTES, pictureClip, pictureUri } from './editPictures.ts';
import { NotCovered } from './privateCover.ts';

const edit = (id: string): Edit => ({
  id,
  framework: 'unknown',
  css: 'none',
  element: { source: null, page: '/orders', selector: `.${id}`, classes: '', text: '', html: '' },
  changes: [{ prop: 'font-size', from: '14px', to: '24px' }],
  status: 'pending',
});

describe('pictureClip', () => {
  it('adds a margin, kept on the page', () => {
    expect(pictureClip({ x: 100, y: 50, width: 200, height: 40 })).toEqual({ x: 92, y: 42, width: 216, height: 56 });
    expect(pictureClip({ x: 2, y: 0, width: 10, height: 10 })).toEqual({ x: 0, y: 0, width: 20, height: 18 });
  });
  it('caps what a huge element shows', () => {
    expect(pictureClip({ x: 0, y: 0, width: 5000, height: 9000 })).toMatchObject({ width: 1200, height: 1200 });
  });
  it('is nothing for a missing or empty element', () => {
    expect(pictureClip(null)).toBeNull();
    expect(pictureClip({ x: 0, y: 0, width: 0, height: 20 })).toBeNull();
    expect(pictureClip({ x: 0, y: 0, width: Number.NaN, height: 20 })).toBeNull();
  });
});

describe('pictureUri', () => {
  it('names the resource Claude reads', () => {
    expect(pictureUri('e_01')).toBe('canvas://edits/e_01/picture');
  });
});

describe('EditPictures', () => {
  it('says why there is none of a page whose private parts can’t be covered, until there is one', async () => {
    const pictures = new EditPictures();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    pictures.setTaker(async () => {
      throw new NotCovered('It kept changing.');
    });
    pictures.request(edit('e_01'));
    await pictures.flushed();
    expect(pictures.why('e_01')).toBe('It kept changing.');
    pictures.setTaker(async () => Buffer.from('png'));
    pictures.request(edit('e_01'));
    await pictures.flushed();
    expect(pictures.why('e_01')).toBeUndefined();
    vi.restoreAllMocks();
  });

  it('takes a picture after the request, without the request waiting for it', async () => {
    const pictures = new EditPictures();
    let release: (b: Buffer) => void = () => {};
    const take = vi.fn(() => new Promise<Buffer>((r) => (release = r)));
    pictures.setTaker(take);
    pictures.request(edit('e_01'));
    expect(pictures.has('e_01')).toBe(false);
    await vi.waitFor(() => expect(take).toHaveBeenCalled());
    release(Buffer.from('png'));
    await pictures.flushed();
    expect(take).toHaveBeenCalledWith('/orders', '.e_01');
    expect(pictures.get('e_01')?.toString()).toBe('png');
  });

  it('takes one picture at a time', async () => {
    const pictures = new EditPictures();
    let live = 0;
    let most = 0;
    pictures.setTaker(async () => {
      most = Math.max(most, ++live);
      await Promise.resolve();
      live--;
      return Buffer.from('x');
    });
    for (const id of ['a', 'b', 'c']) pictures.request(edit(id));
    await pictures.flushed();
    expect(most).toBe(1);
    expect(['a', 'b', 'c'].every((id) => pictures.has(id))).toBe(true);
  });

  it('drops an old picture when the edit is sent again or withdrawn', async () => {
    const pictures = new EditPictures();
    pictures.setTaker(async () => Buffer.from('x'));
    pictures.request(edit('a'));
    await pictures.flushed();
    pictures.setTaker(null);
    pictures.request(edit('a'));
    expect(pictures.has('a')).toBe(false);
    pictures.setTaker(async () => Buffer.from('x'));
    pictures.request(edit('a'));
    await pictures.flushed();
    pictures.drop('a');
    expect(pictures.has('a')).toBe(false);
  });

  it('keeps nothing when there is no browser, the element is not there or the picture is too big', async () => {
    const pictures = new EditPictures();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    pictures.request(edit('none'));
    pictures.setTaker(async () => {
      throw new Error('no Chrome');
    });
    pictures.request(edit('a'));
    pictures.request(edit('b'));
    pictures.setTaker(async () => null);
    pictures.request(edit('c'));
    pictures.setTaker(async () => Buffer.alloc(MAX_PICTURE_BYTES + 1));
    pictures.request(edit('d'));
    await pictures.flushed();
    expect(['none', 'a', 'b', 'c', 'd'].some((id) => pictures.has(id))).toBe(false);
    // Said once, not for every edit.
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('keeps the latest hundred', async () => {
    const pictures = new EditPictures();
    pictures.setTaker(async () => Buffer.from('x'));
    for (let i = 0; i < 102; i++) pictures.request(edit(`e${i}`));
    await pictures.flushed();
    expect(pictures.has('e0')).toBe(false);
    expect(pictures.has('e1')).toBe(false);
    expect(pictures.has('e101')).toBe(true);
  });
});
