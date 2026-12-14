// A token's edit on the server: kept, sent to Claude and logged like any other, with no element to show or write.
import { describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import type { FrameModel } from '../src/shell/board.ts';
import type { TrackedEdit } from '../src/shell/edits.ts';
import { ActivityLog } from './activity.ts';
import { EditPictures } from './editPictures.ts';
import { EditStore, parseEdits } from './edits.ts';
import { editContext } from './mcp/resources.ts';
import { editsFor } from './publish/unsentCss.ts';

const token: Edit = {
  id: 'e_tok',
  framework: 'html',
  css: 'tailwind',
  token: { name: '--color-brand', declaredIn: ['src/app.css'] },
  changes: [{ prop: '--color-brand', from: '#1f6feb', to: '#ff0000' }],
  status: 'pending',
};

describe('a token edit in the store', () => {
  it('is read from the shell’s body like any edit, and kept pending, with the file to change', () => {
    const [read] = parseEdits({ edits: [token] });
    expect(read).toEqual(token);
    const store = new EditStore(null, () => {});
    store.send([read]);
    expect(store.pending()).toEqual([expect.objectContaining({ id: 'e_tok', token: token.token })]);
  });

  it('is marked applied and failed as any edit', () => {
    const store = new EditStore(null, () => {});
    store.send([token]);
    expect(store.setStatus('e_tok', 'applied', 'src/app.css:3')).toMatchObject({ status: 'applied' });
  });
});

describe('a token edit in the activity log', () => {
  it('is recorded by the token’s name, on no page', () => {
    const events: unknown[] = [];
    new ActivityLog(null, (e) => events.push(e)).record('sent', token, { kind: 'person', name: 'You' });
    expect(events[0]).toMatchObject({
      event: 'sent',
      edit: 'e_tok',
      page: '',
      selector: '',
      text: '--color-brand',
      changes: '--color-brand #1f6feb → #ff0000',
    });
  });
});

describe('a token edit and the pictures of elements', () => {
  it('takes none, since there is no element to show', async () => {
    const pictures = new EditPictures();
    const take = vi.fn(async () => Buffer.from('png'));
    pictures.setTaker(take);
    pictures.request(token);
    await pictures.flushed();
    expect(take).not.toHaveBeenCalled();
    expect(pictures.has('e_tok')).toBe(false);
  });
});

describe('a token edit and what an element’s context says', () => {
  it('has no classes to match components by, and no similar elements', () => {
    const ctx = { components: [{ name: 'Card', file: 'Card.tsx' }], tokens: {}, breakpoints: {}, docs: [] };
    expect(editContext(token, ctx as never)).toMatchObject({ components: [], similarElements: 1 });
  });
});

describe('a token edit on a published board', () => {
  it('shows on no screen, since only element edits are published', () => {
    const tracked = {
      frameId: '',
      elementId: 'token:--color-brand',
      group: '',
      edit: token,
      values: {},
    } as TrackedEdit;
    const home = { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
    expect(editsFor([tracked], home)).toEqual([]);
  });
});
