import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectContext } from '../../src/shared/context.ts';
import type { Story } from '../../src/shared/stories.ts';
import { storyPath } from '../../src/shared/stories.ts';
import { EditStore } from '../edits.ts';
import { createMcpServer, type McpOptions } from './server.ts';
import { listedStories, MAX_LISTED, whyStoryMissing } from './storyTools.ts';

const story = (id: string, title: string, name: string, file?: string): Story => ({
  id,
  title,
  name,
  ...(file && { file }),
});

const STORIES = [
  story('forms-button--default', 'Forms/Button', 'Default', 'src/Button.stories.js'),
  story('forms-input--default', 'Forms/Input', 'Default'),
  story('forms-button--disabled', 'Forms/Button', 'Disabled', 'src/Button.stories.js'),
];

describe('the stories as Claude lists them', () => {
  it('are grouped by component, each state with the page that shows it', () => {
    expect(listedStories(STORIES)).toEqual([
      {
        component: 'Forms/Button',
        file: 'src/Button.stories.js',
        states: [
          { name: 'Default', page: storyPath('forms-button--default') },
          { name: 'Disabled', page: storyPath('forms-button--disabled') },
        ],
      },
      { component: 'Forms/Input', states: [{ name: 'Default', page: storyPath('forms-input--default') }] },
    ]);
  });

  it('are those whose component or state has the words asked for', () => {
    expect(listedStories(STORIES, 'INPUT')).toMatchObject([{ component: 'Forms/Input' }]);
    expect(listedStories(STORIES, 'disabled')).toMatchObject([{ states: [{ name: 'Disabled' }] }]);
    expect(listedStories(STORIES, 'button disabled')).toMatchObject([{ states: [{ name: 'Disabled' }] }]);
    expect(listedStories(STORIES, 'nothing like it')).toMatchObject({ components: [], note: expect.any(String) });
  });

  it('say there may be no Storybook here when there are none', () => {
    expect(listedStories([])).toMatchObject({
      components: [],
      note: expect.stringMatching(/may not be a Storybook, or it hasn't finished starting/),
    });
  });

  it('stop at a number of states, saying how many more there are', () => {
    const many = Array.from({ length: MAX_LISTED + 7 }, (_, i) => story(`a--s${i}`, 'A', `S${i}`));
    const listed = listedStories(many) as { components: { states: unknown[] }[]; note: string };
    expect(listed.components[0].states).toHaveLength(MAX_LISTED);
    expect(listed.note).toMatch(/7 more states.*query/);
  });
});

describe('a story that isn’t listed', () => {
  const missing = storyPath('forms-button--loading');

  it('is named with the other states of its component', () => {
    const why = whyStoryMissing(missing, STORIES) as string;
    expect(why).toContain("isn't among the stories Storybook lists");
    expect(why).toContain('hidden from its sidebar');
    expect(why).toContain('allow_missing');
    expect(why).toContain(`Default (${storyPath('forms-button--default')})`);
    expect(why).toContain('Disabled');
    expect(why).not.toContain(storyPath('forms-input--default'));
  });

  it('has none named where its component has none', () => {
    expect(whyStoryMissing(storyPath('nav-bar--default'), STORIES)).not.toContain('Other states');
  });

  it('is no matter for a listed story, a page that is no story, or an empty list', () => {
    expect(whyStoryMissing(storyPath('forms-button--default'), STORIES)).toBeNull();
    expect(whyStoryMissing('/checkout', STORIES)).toBeNull();
    expect(whyStoryMissing(missing, [])).toBeNull();
  });
});

async function connect(opts: McpOptions) {
  const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, opts);
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await server.connect(ours);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(theirs);
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { text: (result.content as { text: string }[])[0].text, isError: !!result.isError };
};

describe('stories over MCP', () => {
  const opts = () => {
    const stories = vi.fn(async () => STORIES);
    const addScreen = vi.fn(async () => null);
    return { stories, addScreen };
  };

  it('are listed by list_stories, which only reads', async () => {
    const client = await connect(opts());
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'list_stories')?.annotations).toMatchObject({ readOnlyHint: true });
    const reply = await call(client, 'list_stories', { query: 'input' });
    expect(JSON.parse(reply.text)).toMatchObject([{ component: 'Forms/Input' }]);
    await client.close();
  });

  it('are listed as none where they can’t be read', async () => {
    const client = await connect({
      stories: async () => {
        throw new Error('no');
      },
    });
    expect(JSON.parse((await call(client, 'list_stories')).text).note).toMatch(/No stories were found/);
    await client.close();
  });

  it('refuse add_screen for one that isn’t listed, unless it may be missing', async () => {
    const o = opts();
    const client = await connect(o);
    const page = storyPath('forms-button--loading');
    const refused = await call(client, 'add_screen', { page });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('Disabled');
    expect(o.addScreen).not.toHaveBeenCalled();
    expect((await call(client, 'add_screen', { page, allow_missing: true })).isError).toBe(false);
    expect((await call(client, 'add_screen', { page: storyPath('forms-button--default') })).isError).toBe(false);
    expect(o.addScreen).toHaveBeenCalledTimes(2);
    await client.close();
  });

  it('refuse nothing when none are listed', async () => {
    const client = await connect({ stories: async () => [], addScreen: async () => null });
    expect((await call(client, 'add_screen', { page: storyPath('x--y') })).isError).toBe(false);
    await client.close();
  });

  it('are read once for a call of many pages, and not at all for one with no story', async () => {
    const o = opts();
    const client = await connect(o);
    await call(client, 'add_screens', { pages: [{ page: '/' }, { page: '/about' }] });
    expect(o.stories).not.toHaveBeenCalled();
    const pages = [{ page: storyPath('forms-button--default') }, { page: storyPath('forms-button--loading') }];
    const reply = await call(client, 'add_screens', { pages, devices: ['Mobile', 'Laptop'] });
    expect(o.stories).toHaveBeenCalledTimes(1);
    expect(JSON.parse(reply.text).refused).toHaveLength(2);
    await client.close();
  });

  it('aren’t read for a page a run may not have', async () => {
    const o = opts();
    const client = await connect({ ...o, run: true, whyNotKnown: async () => 'Not that page.' });
    expect((await call(client, 'add_screen', { page: '/iframe.html' })).text).toBe('Not that page.');
    expect(o.stories).not.toHaveBeenCalled();
    await client.close();
  });
});
