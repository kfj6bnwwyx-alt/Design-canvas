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
  const project = {
    components: [{ name: 'Card', file: 'Card.tsx' }],
    tokens: { '--color-brand': '#1f6feb', '--other': '1px' },
    tokenFiles: { '--color-brand': ['src/theme.css'] },
    breakpoints: {},
    docs: [],
  };

  it('has no classes to match components by, and no similar elements', () => {
    expect(editContext(token, project as never)).toMatchObject({ components: [], similarElements: 1 });
  });

  it('gives the token, where it is declared, how, and what the page computed it to', () => {
    const withComputed = { ...token, token: { ...token.token, computed: '#1f6feb' } } as Edit;
    const out = editContext(withComputed, project as never);
    expect(out.token).toEqual({
      name: '--color-brand',
      declaredIn: ['src/app.css'],
      declaredAs: '#1f6feb',
      computed: '#1f6feb',
    });
    expect(out.tokens).toEqual({ '--color-brand': '#1f6feb' });
  });

  it('names the theme whose declaration it is and gives no base text, which isn’t that declaration’s', () => {
    const themed = { ...token, token: { ...token.token, selector: '.dark' } } as Edit;
    expect(editContext(themed, project as never).token).toEqual({
      name: '--color-brand',
      selector: '.dark',
      declaredIn: ['src/app.css'],
      declaredAs: null,
      computed: null,
    });
  });

  it('passes on the media queries the page declares the token again under, which are not what changed', () => {
    const widths = { ...token, token: { ...token.token, media: ['(min-width: 5000px)'] } } as Edit;
    expect(editContext(widths, project as never).token).toMatchObject({
      name: '--color-brand',
      media: ['(min-width: 5000px)'],
    });
  });

  it('falls back on the project’s files when the edit lists none', () => {
    const bare = { ...token, token: { name: '--color-brand' } } as Edit;
    expect(editContext(bare, project as never).token).toMatchObject({ declaredIn: ['src/theme.css'], computed: null });
  });
});

describe('an element edit that names tokens, and what its context says', () => {
  const project = {
    components: [],
    tokens: { '--surface': '#feffee', '--card': '#ffffff', '--unrelated': '1px' },
    tokenFiles: { '--surface': ['src/theme.css'], '--card': ['src/theme.css', 'src/dark.css'] },
    breakpoints: {},
    docs: [],
  };
  const edit: Edit = {
    id: 'e_el',
    framework: 'html',
    css: 'none',
    element: {
      source: null,
      page: '/',
      selector: '.card',
      classes: 'card',
      text: 'Hi',
      html: '<div class="card">Hi</div>',
    },
    changes: [
      { prop: 'background-color', from: '#feffee', to: 'var(--card)', token: '--card', fromToken: '--surface' },
      { prop: 'padding-top', from: '8px', to: '4px' },
    ],
    status: 'pending',
  };

  it('gives the tokens it uses and replaces, with where each is declared', () => {
    const out = editContext(edit, project as never);
    expect(out.tokens).toEqual({ '--surface': '#feffee', '--card': '#ffffff' });
    expect(out.changeTokens).toEqual({ '--surface': ['src/theme.css'], '--card': ['src/theme.css', 'src/dark.css'] });
  });

  it('gives how many elements are like it on the board, which make a shared component likely', () => {
    expect(editContext(edit, project as never)).toMatchObject({ similarOnBoard: null, sharedComponentLikely: false });
    const counted: Edit = { ...edit, similar: { count: 5, screens: 2 } };
    expect(editContext(counted, project as never)).toMatchObject({
      similarOnBoard: { count: 5, screens: 2 },
      sharedComponentLikely: true,
    });
    const alone: Edit = { ...edit, similar: { count: 1, screens: 3 } };
    expect(editContext(alone, project as never).sharedComponentLikely).toBe(false);
  });

  it('has none for an edit that names no token', () => {
    const plain = { ...edit, changes: [edit.changes[1]] } as Edit;
    expect(editContext(plain, project as never).changeTokens).toEqual({});
  });
});

describe('a token edit on a published board', () => {
  it('shows on every screen of the board but a variant’s, since a token is the board’s', () => {
    const tracked = {
      frameId: '',
      elementId: 'token:--color-brand',
      group: '',
      edit: token,
      values: {},
    } as TrackedEdit;
    const home = { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
    expect(editsFor([tracked], home)).toEqual([tracked]);
    expect(editsFor([tracked], { ...home, variant: { name: 'B', of: 'f_other' } })).toEqual([]);
  });
});

describe('an edit whose files look generated', () => {
  const ctx = {
    components: [],
    tokens: {},
    tokenFiles: {},
    breakpoints: {},
    docs: [],
    generated: { folders: { 'public/assets': 'git ignores it' }, files: {} },
  };

  it('says so of the file it would change, and names the folders', () => {
    const made = { ...token, token: { ...token.token, declaredIn: ['public/assets/app.css', 'src/app.css'] } } as Edit;
    expect(editContext(made, ctx as never)).toMatchObject({
      looksGenerated: { 'public/assets/app.css': 'in public/assets, git ignores it' },
      generatedFolders: { 'public/assets': 'git ignores it' },
    });
  });

  it('says so of the source an element gives, and nothing of an edit whose files are written by hand', () => {
    const element = { ...token, token: undefined, element: { classes: '', similar: 1, source: 'dist/a.js:3:1' } };
    expect(editContext(element as never, ctx as never).looksGenerated).toEqual({
      'dist/a.js': 'in dist, a build folder, by its name',
    });
    expect(editContext(token, { ...ctx, generated: undefined } as never)).not.toHaveProperty('looksGenerated');
  });
});
