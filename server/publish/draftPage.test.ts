import { type DefaultTreeAdapterMap, parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { draftCsp } from '../drafts.ts';
import { asChecked, DRAFT_NOT_SHOWN, PUBLISHED_DRAFT_CSP, publishedDraft } from './draftPage.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const DRAFT = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://evil.example">
<title>Pricing</title><script>fetch('https://evil.example')</script></head><body><h1>Pricing</h1>
<iframe srcdoc="<script>1</script>"></iframe></body></html>`;

const isElement = (n: Node): n is Element => 'attrs' in n;

function elements(node: Node, out: Element[] = []): Element[] {
  if (isElement(node)) out.push(node);
  if ('childNodes' in node) for (const c of node.childNodes) elements(c, out);
  if ('content' in node) elements(node.content, out);
  return out;
}

const attrsOf = (el: Element | undefined) => el?.attrs.map((a) => [a.name, a.value]);

/** What a browser would make of the page: its scripts, and what its head starts with. */
function asParsed(html: string) {
  const all = elements(parse(html));
  const head = all.find((e) => e.tagName === 'head');
  const first = head?.childNodes.find(isElement);
  return {
    scripts: all.filter((e) => e.nodeName === 'script').map(attrsOf),
    firstInHead: attrsOf(first?.nodeName === 'meta' && head?.childNodes[0] === first ? first : undefined),
    handlers: all.flatMap((e) => e.attrs.filter((a) => a.name.startsWith('on')).map((a) => a.name)),
  };
}

const OUR_SCRIPT = [
  ['src', '../inspector.js'],
  ['data-canvas-board', 'self'],
  ['defer', ''],
];
const OUR_POLICY = [
  ['http-equiv', 'Content-Security-Policy'],
  ['content', PUBLISHED_DRAFT_CSP],
];

describe('publishedDraft', () => {
  const out = publishedDraft(DRAFT);

  it('starts its head with the policy, then the inspector', () => {
    expect(asParsed(out)).toEqual({ scripts: [OUR_SCRIPT], firstInHead: OUR_POLICY, handlers: [] });
    const head = out.slice(out.indexOf('<head>') + '<head>'.length);
    expect(head.startsWith(`<meta http-equiv="Content-Security-Policy" content="${PUBLISHED_DRAFT_CSP}">`)).toBe(true);
    expect(head.indexOf('<script src="../inspector.js" data-canvas-board="self" defer=""></script>')).toBeLessThan(
      head.indexOf('<title>'),
    );
  });

  it('turns off what the draft had that sends its page elsewhere', () => {
    expect(out).toContain('data-off-http-equiv="refresh"');
    expect(out).not.toContain('<iframe');
  });

  const ATTACK = `<script>alert(document.domain)</script>`;
  it.each([
    ['an attribute of html', `<html data-x='<head>${ATTACK}'><head></head><body>hi</body></html>`],
    ['an attribute of html, with no head', `<html data-x="<head>${ATTACK}"><body>hi</body></html>`],
    ['an attribute of body', `<body data-x='<head>${ATTACK}'>hi</body>`],
    ['an attribute of another element', `<p title='<head>${ATTACK}'>hi</p><head></head>`],
    ['an uppercase attribute', `<HTML DATA-X='<HEAD>${ATTACK}'><HEAD></HEAD><BODY>hi</BODY></HTML>`],
    ['a head with attributes in an attribute', `<html data-x='<head lang="x">${ATTACK}'><head></head></html>`],
    ['a comment', `<!-- <head>${ATTACK} --><html><head></head></html>`],
    ['a comment in the head', `<html><head><!-- <head> --></head></html>`],
    ['a title', `<title><head>${ATTACK}</title>`],
    ['a textarea', `<textarea><head>${ATTACK}</textarea>`],
    ['a noscript', `<html><head><noscript><head>${ATTACK}</noscript></head></html>`],
    ['a plaintext', `<plaintext><head>${ATTACK}`],
    ['an SVG title', `<svg><title><head>${ATTACK}</title></svg>`],
    ['a template', `<template><head>${ATTACK}</template>`],
  ])('runs only the inspector, with the policy first, when <head> is in %s', (_, html) => {
    const published = publishedDraft(html);
    expect(asParsed(published)).toEqual({ scripts: [OUR_SCRIPT], firstInHead: OUR_POLICY, handlers: [] });
    expect(asChecked(published)).toBe(true);
  });
});

describe('asChecked', () => {
  const good = publishedDraft('<p>Hi</p>');

  it('takes what publishedDraft writes', () => {
    expect(asChecked(good)).toBe(true);
  });

  it.each([
    ['a second script', good.replace('<p>Hi</p>', '<p>Hi</p><script>1</script>')],
    ['our script with another attribute', good.replace('defer=""', 'defer="" onload="1"')],
    ['no policy first', good.replace('<head>', '<head><title>t</title>')],
    ['a policy that is not ours', good.replace("frame-src 'none'", 'frame-src *')],
    ['markup that reads differently once parsed', good.replace('<p>Hi</p>', '<p>Hi')],
    ['the old way of adding the tags', `<html data-x="<head><script>1</script>"><head></head></html>`],
  ])('refuses %s', (_, html) => {
    expect(asChecked(html)).toBe(false);
  });

  it('has a page to publish instead, which has the policy and runs nothing', () => {
    const parsed = asParsed(DRAFT_NOT_SHOWN);
    expect(parsed).toEqual({ scripts: [], firstInHead: OUR_POLICY, handlers: [] });
  });
});

describe('the policy', () => {
  it('runs no inline script and nothing from elsewhere', () => {
    expect(PUBLISHED_DRAFT_CSP).toContain("script-src 'self';");
    expect(PUBLISHED_DRAFT_CSP).not.toContain("unsafe-inline'; font");
    expect(PUBLISHED_DRAFT_CSP).not.toMatch(/script-src[^;]*(unsafe|https?:)/);
  });

  it('keeps what the served policy has that a meta can carry, without the app', () => {
    const served = draftCsp('http://localhost:4401')
      .split('; ')
      .filter((d) => !d.startsWith('sandbox'))
      .map((d) => d.replace(' http://localhost:4401', ''));
    expect(PUBLISHED_DRAFT_CSP.split('; ')).toEqual(served);
  });
});

it('publishes nothing that says where an element is written in the project', () => {
  const at = 'data-canvas-source="src/Plan.tsx:4:7"';
  const out = publishedDraft(
    `<!doctype html><title>x</title><main ${at}><svg ${at}><path ${at}/></svg><template><p ${at}>y</p></template></main>`,
  );
  expect(out).toContain('<main>');
  expect(out).toContain('<p>y</p>');
  expect(out).not.toMatch(/canvas-source|Plan\.tsx/);
});
