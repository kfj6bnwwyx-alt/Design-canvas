import { describe, expect, it } from 'vitest';
import { componentKey, MAX_STORIES, parseStories, parseStoryIndex, storyId, storyPath } from './stories.ts';

const entry = (id: string, more: object = {}) => ({
  type: 'story',
  id,
  title: 'Forms/Button',
  name: 'Default',
  ...more,
});
const index = (...list: { id: unknown }[]) => ({ v: 5, entries: Object.fromEntries(list.map((e, i) => [`k${i}`, e])) });
const ids = (body: unknown) => parseStoryIndex(body).map((s) => s.id);

describe('a story’s path', () => {
  it('is the iframe page of the story, its id encoded', () => {
    expect(storyPath('forms-button--default')).toBe('/iframe.html?id=forms-button--default&viewMode=story');
    expect(storyId(storyPath('入力--既定'))).toBe('入力--既定');
    expect(storyId(storyPath('a&b--c#d'))).toBe('a&b--c#d');
  });

  it('is read only from a story’s page', () => {
    expect(storyId('/iframe.html?id=x--docs&viewMode=docs')).toBeNull();
    expect(storyId('/orders?id=a--b')).toBeNull();
    expect(storyId('//elsewhere.test/iframe.html?id=a--b')).toBeNull();
    expect(storyId('/iframe.html')).toBeNull();
    expect(storyId('/iframe.html?viewMode=story')).toBeNull();
    expect(storyId('/iframe.html?id=plain')).toBeNull();
    expect(storyId('/iframe.html?id=a--b%0A')).toBeNull();
    expect(storyId('/iframe.html?id=a--b#part')).toBe('a--b');
  });

  it('gives null for a broken escape, and doesn’t throw', () => {
    expect(storyId('/iframe.html?id=a--%E0%A4%A')).toBeNull();
    expect(storyId('/iframe.html?id=a--%zz')).toBeNull();
    expect(componentKey('/iframe.html?id=%')).toBeNull();
  });

  it('takes a viewMode it can’t read as not a story’s page, and only a missing one as story', () => {
    expect(storyId('/iframe.html?id=a--b&viewMode=%zz')).toBeNull();
    expect(storyId('/iframe.html?id=a--b&viewMode=')).toBeNull();
    expect(storyId('/iframe.html?id=a--b')).toBe('a--b');
  });

  it('names its component by the id up to the last --', () => {
    expect(componentKey(storyPath('forms-button--default'))).toBe('forms-button');
    expect(componentKey('/iframe.html?args=size:2&id=forms-button--big')).toBe('forms-button');
    expect(componentKey(storyPath('a--b--c'))).toBe('a--b');
    expect(componentKey('/orders')).toBeNull();
  });
});

describe('parseStoryIndex', () => {
  it('keeps index order, and drops docs and test entries', () => {
    const body = index(
      entry('b--two'),
      entry('a--docs', { type: 'docs' }),
      entry('a--test', { subtype: 'test' }),
      entry('a--one', { subtype: 'story' }),
    );
    expect(ids(body)).toEqual(['b--two', 'a--one']);
  });

  it('drops a story without the dev tag when any entry has it', () => {
    const tagged = index(
      entry('a--shown', { tags: ['dev'] }),
      entry('a--hidden', { tags: ['test'] }),
      entry('a--none'),
    );
    expect(ids(tagged)).toEqual(['a--shown']);
    const byDocs = index(entry('a--docs', { type: 'docs', tags: ['dev'] }), entry('a--hidden', { tags: [] }));
    expect(ids(byDocs)).toEqual([]);
  });

  it('keeps every story when no entry has the dev tag', () => {
    expect(ids(index(entry('a--one', { tags: ['test'] }), entry('a--two')))).toEqual(['a--one', 'a--two']);
  });

  it('gives files relative to the project, and leaves out any other path', () => {
    const [story] = parseStoryIndex(
      index(entry('a--b', { importPath: './src/Button.stories.jsx', componentPath: './src/Button.jsx' })),
    );
    expect(story).toEqual({
      id: 'a--b',
      title: 'Forms/Button',
      name: 'Default',
      file: 'src/Button.stories.jsx',
      component: 'src/Button.jsx',
    });
    const bad = [
      '/etc/passwd',
      './../x.jsx',
      './src/../../x',
      'src/x.jsx',
      './/etc/x',
      './C:/x',
      './a\\..\\x',
      './a\nb',
      './',
      7,
    ];
    for (const path of bad) {
      expect(parseStoryIndex(index(entry('a--b', { importPath: path, componentPath: path })))).toEqual([
        { id: 'a--b', title: 'Forms/Button', name: 'Default' },
      ]);
    }
  });

  it('drops an entry whose id or text won’t do', () => {
    const body = index(
      { ...entry('x--y'), id: 7 },
      entry('plain'),
      entry('a--b\u0000'),
      entry('a--\ud800'),
      entry(`a--${'x'.repeat(298)}`),
      entry('a--b', { title: 4 }),
      entry('a--c', { name: undefined }),
      entry(`a--${'x'.repeat(297)}`),
    );
    expect(ids(body)).toEqual([`a--${'x'.repeat(297)}`]);
  });

  it('cuts long text and takes control characters out', () => {
    const [long] = parseStoryIndex(index(entry('a--b', { title: 't'.repeat(500), name: `${'n'.repeat(99)}😀` })));
    expect(long.title).toBe('t'.repeat(200));
    expect(long.name).toBe('n'.repeat(99));
    const [odd] = parseStoryIndex(index(entry('a--b', { title: 'A\u0007B\n', name: '\u009bC' })));
    expect([odd.title, odd.name]).toEqual(['AB', 'C']);
  });

  it('keeps the first of two entries with one id', () => {
    const [only, ...rest] = parseStoryIndex(index(entry('a--b', { name: 'First' }), entry('a--b', { name: 'Again' })));
    expect([only.name, rest]).toEqual(['First', []]);
    expect(ids(index(entry('a--b'), entry('a--c'), entry('a--b')))).toEqual(['a--b', 'a--c']);
  });

  it('stops at the most it takes', () => {
    const many = index(...Array.from({ length: MAX_STORIES + 5 }, (_, i) => entry(`a--${i}`)));
    expect(parseStoryIndex(many)).toHaveLength(MAX_STORIES);
  });

  it('gives nothing for what isn’t an index', () => {
    for (const body of [null, [], { entries: [] }, { name: 'my-api' }, { entries: { a: null } }]) {
      expect(parseStoryIndex(body)).toEqual([]);
    }
  });
});

describe('parseStories', () => {
  const story = { id: 'a--b', title: 'A', name: 'B', file: 'src/a.jsx', component: 'src/b.jsx' };

  it('reads our server’s answer, checked again', () => {
    expect(
      parseStories({
        stories: [story, { ...story, id: 'no' }, null, { ...story, id: 'a--c', file: '/x', component: '../y' }],
      }),
    ).toEqual([story, { id: 'a--c', title: 'A', name: 'B' }]);
    const many = Array.from({ length: MAX_STORIES + 1 }, (_, i) => ({ ...story, id: `a--${i}` }));
    expect(parseStories({ stories: many })).toHaveLength(MAX_STORIES);
    expect(parseStories({ stories: [story, { ...story, name: 'Again' }] })).toEqual([story]);
    for (const body of [null, [], {}, { stories: 'x' }]) expect(parseStories(body)).toEqual([]);
  });
});

describe('a story whose page is too long for a path', () => {
  const long = `${'入'.repeat(290)}--a`;
  const answer = (id: string) => ({ id, title: 'A', name: 'B' });

  it('is left out of the index and the server’s answer', () => {
    expect(ids(index(entry(long, { tags: ['dev'] }), entry('a--b', { tags: ['dev'] })))).toEqual(['a--b']);
    expect(parseStories({ stories: [answer(long), answer('a--b')] }).map((s) => s.id)).toEqual(['a--b']);
  });
});
