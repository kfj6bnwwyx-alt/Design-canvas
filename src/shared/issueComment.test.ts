import { describe, expect, it } from 'vitest';
import type { CommentAnchor } from './comment.ts';
import { INVITATION, type IssueComment, issueUrl, readIssueComment } from './issueComment.ts';

const REPO = 'https://github.com/acme/site';
const element: CommentAnchor = {
  kind: 'element',
  page: '/pricing',
  selector: 'main > .hero a.btn',
  text: 'Buy now',
  html: '<a class="btn">Buy now</a>',
  offset: { x: 0.5, y: 0.25 },
};
const comment: IssueComment = {
  anchor: element,
  breakpoint: 'Mobile',
  screen: 'Pricing',
  element: 'Buy now button',
  board: 'https://acme.github.io/site/',
};

const parts = (url: string) => {
  const u = new URL(url);
  return { title: u.searchParams.get('title') ?? '', body: u.searchParams.get('body') ?? '', u };
};

describe('issueUrl', () => {
  it('fills in GitHub’s new-issue form', () => {
    const { title, body, u } = parts(issueUrl(REPO, comment));
    expect(u.origin + u.pathname).toBe(`${REPO}/issues/new`);
    expect(u.searchParams.get('labels')).toBe('canvas');
    expect(title).toBe('Comment on “Buy now” · /pricing');
    expect(
      body.startsWith(`${INVITATION}\n\n---\nScreen: Pricing (Mobile)\nPage: /pricing\nElement: Buy now button`),
    ).toBe(true);
    expect(body).toContain('Board: https://acme.github.io/site/');
    expect(body).toMatch(/<!-- canvas-comment \{.*\} -->\n$/);
  });

  it('keeps the machine-readable block safe inside an HTML comment', () => {
    const tricky = { ...element, text: 'a -- b <script>', html: '<!-- x --> --> ---' };
    const { body } = parts(issueUrl(REPO, { ...comment, anchor: tricky }));
    const block = body.slice(body.indexOf('<!-- canvas-comment ') + 20, body.lastIndexOf(' -->'));
    expect(block).not.toMatch(/--|<|>/);
    expect(readIssueComment(body)?.anchor).toEqual(tricky);
  });

  it('stays under the limit, cutting html first, then text, and keeping the selector whole', () => {
    const big = { ...element, html: '<p>é</p>'.repeat(3000), text: 'word '.repeat(2000) };
    const url = issueUrl(REPO, { ...comment, anchor: big });
    expect(url.length).toBeLessThanOrEqual(6000);
    const read = readIssueComment(parts(url).body);
    expect(read?.anchor.kind === 'element' && read.anchor.selector).toBe(element.selector);
    expect(read?.anchor.kind === 'element' && read.anchor.html.length).toBeLessThan(big.html.length);
  });

  it('pins an element whose selector alone is too long to its page', () => {
    const wild = { ...element, selector: `[data-x="${'é'.repeat(1900)}"]` };
    const url = issueUrl(REPO, { ...comment, anchor: wild });
    expect(url.length).toBeLessThanOrEqual(6000);
    expect(readIssueComment(parts(url).body)?.anchor).toEqual({
      kind: 'screen',
      page: '/pricing',
      offset: element.offset,
    });
  });

  it('stays under the limit when the page’s own address is too long, which a page’s script can make it', () => {
    const page = `/${'é'.repeat(5000)}`;
    for (const anchor of [
      { ...element, page },
      { kind: 'screen' as const, page, offset: element.offset },
    ]) {
      const url = issueUrl(REPO, { ...comment, anchor });
      expect(url.length).toBeLessThanOrEqual(6000);
      const read = readIssueComment(parts(url).body)?.anchor;
      expect(read?.kind === 'screen' && read.page.length).toBe(500);
    }
  });

  it('titles screen and canvas spots', () => {
    const screen = issueUrl(REPO, { ...comment, anchor: { kind: 'screen', page: '/a', offset: { x: 0, y: 0 } } });
    expect(parts(screen).title).toBe('Comment on /a');
    const canvas = issueUrl(REPO, { screen: 'x', anchor: { kind: 'canvas', x: -5, y: 10 } });
    expect(parts(canvas).title).toBe('Comment on the canvas');
    expect(readIssueComment(parts(canvas).body)?.anchor).toEqual({ kind: 'canvas', x: -5, y: 10 });
  });

  it('refuses a repository that is not a GitHub one', () => {
    expect(() => issueUrl('https://evil.example/a/b', comment)).toThrow();
  });

  it('leaves out a board link that is not a web address, and flattens line breaks in names', () => {
    const { body } = parts(issueUrl(REPO, { ...comment, board: 'javascript:alert(1)', screen: 'A\n---\nB' }));
    expect(body).not.toContain('Board:');
    expect(body).toContain('Screen: A --- B (Mobile)');
  });
});

describe('readIssueComment', () => {
  const written = parts(issueUrl(REPO, comment)).body;

  it('reads back the anchor and breakpoint, with no words when the invitation is untouched', () => {
    expect(readIssueComment(written)).toEqual({ anchor: element, breakpoint: 'Mobile', text: '' });
  });

  it('returns the person’s words in place of the invitation', () => {
    const body = written.replace(INVITATION, 'The price is\nhard to find.');
    expect(readIssueComment(body)?.text).toBe('The price is\nhard to find.');
  });

  it('keeps words written after the footer, and an untouched invitation next to them', () => {
    const body = written.replace('<!-- canvas', 'Also this.\n\n<!-- canvas');
    expect(readIssueComment(body)?.text).toBe('Also this.');
  });

  it('survives CRLF line endings', () => {
    const body = written.replace(INVITATION, 'Words here.').replace(/\n/g, '\r\n');
    expect(readIssueComment(body)).toEqual({ anchor: element, breakpoint: 'Mobile', text: 'Words here.' });
  });

  it('is null without a block, with a block that does not read, or with a foreign anchor', () => {
    expect(readIssueComment('Just a bug report.')).toBeNull();
    expect(readIssueComment('<!-- canvas-comment {nope} -->')).toBeNull();
    expect(readIssueComment('<!-- canvas-comment {"v":2,"anchor":{}} -->')).toBeNull();
    const evil = JSON.stringify({ v: 1, anchor: { ...element, page: '//evil.example' } });
    expect(readIssueComment(`hi\n<!-- canvas-comment ${evil} -->`)).toBeNull();
  });

  it('is null for two blocks and for an oversized one', () => {
    const block = /<!-- canvas-comment .* -->/.exec(written)?.[0] ?? '';
    expect(readIssueComment(`${written}\n${block}`)).toBeNull();
    const huge = JSON.stringify({ v: 1, anchor: { ...element, text: 'x'.repeat(40_000) } });
    expect(readIssueComment(`<!-- canvas-comment ${huge} -->`)).toBeNull();
  });

  it('drops an unusable breakpoint rather than the comment', () => {
    const json = JSON.stringify({ v: 1, anchor: element, breakpoint: 7 });
    expect(readIssueComment(`<!-- canvas-comment ${json} -->`)).toEqual({ anchor: element, text: '' });
  });
});
