import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import type { Owner } from '../../src/shared/components.ts';
import type { ProjectContext } from '../../src/shared/context.ts';
import type { ElementEdit } from '../../src/shared/edit.ts';
import { storyPath } from '../../src/shared/stories.ts';
import { EditStore } from '../edits.ts';
import { GUIDES, INSTRUCTIONS } from './instructions.ts';
import { editContext } from './resources.ts';
import { createMcpServer } from './server.ts';

const ctx = { components: [], tokens: {}, tokenFiles: {}, breakpoints: {}, docs: [] } as unknown as ProjectContext;
const edit = (more: object = {}): ElementEdit => ({
  id: 'e_01',
  framework: 'react',
  css: 'none',
  element: { source: null, page: '/', selector: 'h1', classes: '', text: 'Hi', html: '<h1>', ...more },
  changes: [{ prop: 'padding-top', from: '12px', to: '14px' }],
  status: 'pending',
});

describe('where the page says an element is written, as Claude is told of it', () => {
  it('is in the edit’s context as a hint, saying whose place it is', () => {
    expect(editContext(edit({ source: 'src/A.tsx:12:5' }), ctx).sourceHint).toMatchObject({
      file: 'src/A.tsx',
      line: 12,
      column: 5,
      of: 'the element',
      note: expect.stringContaining('a hint'),
    });
    expect(editContext(edit({ sourceWithin: 'src/B.tsx:3:1' }), ctx).sourceHint).toMatchObject({
      file: 'src/B.tsx',
      of: expect.stringContaining('around it'),
    });
    expect(editContext(edit(), ctx)).not.toHaveProperty('sourceHint');
  });

  it('is a hint to confirm in the instructions and the guide to edits, which still say how to search without it', () => {
    expect(INSTRUCTIONS).toMatch(/element\.source \(file:line:column\) is a hint/);
    expect(GUIDES.edits).toContain('Both are hints, not facts');
    expect(GUIDES.edits).toContain('element.sourceWithin');
  });
});

describe('the component an edit was made in, as Claude is told of it', () => {
  const button = { name: 'Button', file: 'src/Button.tsx', line: 3, reach: 'every' as const };
  const made = { ...edit({ source: 'src/Button.tsx:5:5' }), componentReach: button };
  const owner = { kind: 'component', id: 'x', name: 'Button', file: 'src/Button.tsx', line: 5, uses: 2 } as const;
  const changed = (now: Owner | null) => editContext(made, ctx, [], now).componentChanged;

  it('is compared with what the source says now, and a disagreement is said', () => {
    expect(changed({ ...owner, declaredAt: 7 })).toBeUndefined();
    expect(changed({ ...owner, name: 'Link', declaredAt: 7 })).toMatchObject({
      was: { name: 'Button', file: 'src/Button.tsx' },
      now: { name: 'Link', file: 'src/Button.tsx', line: 7 },
    });
    expect(changed({ kind: 'page', file: 'src/Home.tsx', line: 4 })).toMatchObject({ now: { file: 'src/Home.tsx' } });
    expect(changed({ kind: 'unknown', why: 'notFound' })).toMatchObject({ now: null });
    // Not asked, or no answer: nothing is known to say.
    expect(changed(null)).toBeUndefined();
    expect(editContext(edit(), ctx, [], { ...owner, declaredAt: 7 })).not.toHaveProperty('componentChanged');
  });
});

describe('the story an edit is on, as Claude is told of it', () => {
  const stories = [
    {
      id: 'forms-button--default',
      title: 'Forms/Button',
      name: 'Default',
      file: 'src/Button.stories.js',
      component: 'src/Button.js',
    },
  ];

  it('names its component’s files, from the project’s folder', () => {
    expect(editContext(edit({ page: storyPath('forms-button--default') }), ctx, stories).story).toEqual({
      title: 'Forms/Button',
      name: 'Default',
      file: 'src/Button.stories.js',
      component: 'src/Button.js',
    });
  });

  it('is left out on any other page, and for a story that isn’t listed', () => {
    expect(editContext(edit(), ctx, stories)).not.toHaveProperty('story');
    expect(editContext(edit({ page: storyPath('forms-button--other') }), ctx, stories)).not.toHaveProperty('story');
    expect(editContext(edit({ page: storyPath('forms-button--default') }), ctx)).not.toHaveProperty('story');
  });

  it('says in the guide to edits that the change belongs in the component’s file', () => {
    expect(GUIDES.edits).toMatch(/component's file, not its story, unless the story itself sets the value/);
  });

  const served = async (page: string, read: () => Promise<typeof stories>) => {
    const store = new EditStore(null, () => {});
    store.send([edit({ page })]);
    const server = createMcpServer(store, async () => ctx, { stories: read });
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const got = await client.readResource({ uri: 'canvas://edits/e_01/context' });
    await client.close();
    return JSON.parse((got.contents[0] as { text: string }).text);
  };

  it('is read from the index only for a story’s page', async () => {
    const read = vi.fn(async () => stories);
    expect(await served('/', read)).not.toHaveProperty('story');
    expect(read).not.toHaveBeenCalled();
    expect((await served(storyPath('forms-button--default'), read)).story.component).toBe('src/Button.js');
  });

  it('is left out when the stories can’t be read, or take too long', async () => {
    const page = storyPath('forms-button--default');
    expect(await served(page, () => Promise.reject(new Error('no')))).not.toHaveProperty('story');
    expect(await served(page, () => new Promise<typeof stories>(() => {}))).not.toHaveProperty('story');
  }, 10_000);
});
