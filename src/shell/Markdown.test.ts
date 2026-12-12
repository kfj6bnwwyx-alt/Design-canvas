// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MdBlock } from '../shared/markdown.ts';
import { projectImageUrl } from '../shared/projectImage.ts';
import { Markdown } from './Markdown.tsx';
import { ProjectImages } from './markdownImages.ts';
import { render } from './testRender.ts';

// The parser stays the real one unless a test hands the component a tree it can't draw.
const parsed = vi.hoisted(() => ({ tree: null as unknown }));
vi.mock('../shared/markdown.ts', async (load) => {
  const real = await load<typeof import('../shared/markdown.ts')>();
  return { ...real, parseDocument: (text: string) => (parsed.tree as MdBlock[] | null) ?? real.parseDocument(text) };
});

const show = (text: string, className?: string) => render(createElement(Markdown, { text, className })).host;

describe('Markdown', () => {
  it('renders headings, lists, code and tables as elements', () => {
    const host = show('# T\n\n1. a\n2. b\n\n- [x] done\n- [ ] todo\n\n```js\nlet a\n```\n\n| h |\n|:-:|\n| c |');
    expect(host.querySelector('h1')?.textContent).toBe('T');
    expect(host.querySelectorAll('ol li')).toHaveLength(2);
    const boxes = [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(host.querySelector('pre code')?.textContent).toBe('let a');
    expect(host.querySelector('.md-table table td')?.textContent).toBe('c');
  });

  it('applies a class beside the base one', () => {
    expect(show('x', 'wide').firstElementChild?.className).toBe('md wide');
  });

  it('opens http links in a new tab safely', () => {
    const a = show('[a](https://x.test)').querySelector('a');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('asks another site for an image only when the person does', () => {
    const host = show('![p](https://x.test/p.png?q=secret)');
    expect(host.querySelector('img')).toBeNull();
    const button = host.querySelector('button');
    expect(button?.textContent).toBe('Show image: p from x.test');
    act(() => button?.click());
    const img = host.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://x.test/p.png?q=secret');
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img?.getAttribute('alt')).toBe('p');
  });

  it('turns nothing hostile into an element', () => {
    const host = show('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))');
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('a')).toBeNull();
    expect(host.querySelector('[onerror]')).toBeNull();
    expect(host.textContent).toContain('<script>alert(1)</script>');
    expect(host.textContent).toContain('x');
  });

  it('shows the text as written when drawing it fails, and draws a new text again', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    parsed.tree = [{ t: 'heading', depth: 7, children: [] }];
    try {
      const { host, rerender } = render(createElement(Markdown, { text: '# *hi*', className: 'wide' }));
      const pre = host.querySelector('pre');
      expect(pre?.textContent).toBe('# *hi*');
      expect(pre?.className).toBe('md wide md-plain');
      parsed.tree = null;
      rerender(createElement(Markdown, { text: '# ok', className: 'wide' }));
      expect(host.querySelector('h1')?.textContent).toBe('ok');
    } finally {
      parsed.tree = null;
      quiet.mockRestore();
    }
  });

  it('draws a hostile document instead of throwing', () => {
    expect(() => show('>'.repeat(10_000))).not.toThrow();
    expect(show('- '.repeat(3000)).querySelector('.md')).not.toBeNull();
  });
});

describe('links within a document', () => {
  it('scroll to the heading, in that document only, and open no tab', () => {
    const one = show('[go](#steps)\n\n## Intro\n\n## Steps');
    const two = show('## Steps');
    const scrolled: Element[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
    const link = one.querySelector('a');
    expect(link?.getAttribute('target')).toBeNull();
    act(() => link?.click());
    expect(scrolled).toEqual([one.querySelectorAll('h2')[1]]);
    expect(scrolled[0]).not.toBe(two.querySelector('h2'));
    // A link to nothing is left alone.
    const lost = show('[go](#nowhere)');
    act(() => lost.querySelector('a')?.click());
    expect(scrolled).toHaveLength(1);
  });
});

describe('footnotes', () => {
  const doc = 'Claim[^a] and again[^a].\n\n[^a]: The source.\n';

  it('number the marker, and draw the note at the foot with a way back for each citing', () => {
    const host = show(doc);
    expect(host.querySelector('sup a')?.textContent).toBe('1');
    expect(host.querySelectorAll('sup')).toHaveLength(2);
    const note = host.querySelector('.md-notes li');
    expect(note?.textContent).toContain('The source.');
    expect([...(note?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual(['↩', '↩2']);
  });

  it('are linked both ways', () => {
    const host = show(doc);
    const scrolled: string[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.dataset.mdId ?? '');
    };
    act(() => host.querySelector<HTMLElement>('sup a')?.click());
    act(() => host.querySelector<HTMLElement>('.md-notes a')?.click());
    act(() => host.querySelectorAll<HTMLElement>('.md-notes a')[1]?.click());
    expect(scrolled).toEqual(['fn:a', 'fnref:a', 'fnref:a:2']);
  });
});

describe('images of the project', () => {
  const doc = 'See ![the shot](docs/shot.png) here.';

  it('are drawn from the canvas where it serves them, with no click', () => {
    const host = render(
      createElement(ProjectImages.Provider, { value: projectImageUrl }, createElement(Markdown, { text: doc })),
    ).host;
    const img = host.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/__canvas/api/project-image?path=docs%2Fshot.png');
    expect(img?.getAttribute('alt')).toBe('the shot');
    expect(host.querySelector('button')).toBeNull();
  });

  it('show their alt text where nothing serves them, or when the file is not there', () => {
    expect(show(doc).querySelector('img')).toBeNull();
    expect(show(doc).textContent).toBe('See the shot here.');
    const host = render(
      createElement(ProjectImages.Provider, { value: projectImageUrl }, createElement(Markdown, { text: doc })),
    ).host;
    act(() => {
      host.querySelector('img')?.dispatchEvent(new Event('error'));
    });
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toBe('See the shot here.');
  });
});
