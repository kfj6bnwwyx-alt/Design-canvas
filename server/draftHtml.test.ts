import { type DefaultTreeAdapterMap, parse } from 'parse5';
import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { disarmedDraft, runsScript } from './draftHtml.ts';

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

type Node = DefaultTreeAdapterMap['node'];

const relsOf = (html: string) => [...html.matchAll(/<link[^>]*?\srel="([^"]*)"/g)].map((m) => m[1]);

describe('disarmedDraft', () => {
  it.each([
    '<meta http-equiv="refresh" content="0;url=https://evil">',
    "<META HTTP-EQUIV='re&#102;resh' content=0;url=https://evil>",
    "<meta a=b' http-equiv=refresh content=0;url=https://evil>",
    '<meta/http-equiv=refresh content=0;url=https://evil>',
  ])('turns off a refresh written as %s', (html) => {
    expect(disarmedDraft(html).toLowerCase()).not.toMatch(/\shttp-equiv=/);
  });

  it.each([
    '<link rel="prerender" href="https://evil/?d=1">',
    '<link rel="pre&#114;ender" href="https://evil/?d=1">',
    '<LINK REL=PRERENDER href=https://evil/?d=1>',
    '<link rel="stylesheet prerender" href="https://evil/?d=1">',
    '<link rel="next" href="https://evil/?d=1">',
    '<link rel="\tprerender\n" href="https://evil/?d=1">',
    '<template><link rel="prerender" href="https://evil/?d=1"></template>',
    '<svg><link rel="prerender" href="https://evil/?d=1"></svg>',
  ])('turns off a link written as %s', (html) => {
    expect(relsOf(disarmedDraft(html))).toEqual([]);
  });

  it.each([
    '<iframe hidden srcdoc="<link rel=prerender href=\'https://evil/?d=1\'>"></iframe>',
    '<IFRAME SRCDOC="&lt;link rel=prerender href=https://evil/&gt;"></IFRAME>',
    '<object data="https://evil/?d=1"></object>',
    '<embed src="https://evil/?d=1">',
    '<frameset><frame src="https://evil/?d=1"></frameset>',
    '<fencedframe></fencedframe>',
  ])('turns off a frame written as %s', (html) => {
    expect(disarmedDraft(html)).not.toMatch(/<(iframe|object|embed|frame|fencedframe)\b/i);
  });

  it('refuses a draft with so many tags that parsing it would hold everything up', () => {
    let out = '';
    const ms = cpuTime(() => {
      out = disarmedDraft('<div>'.repeat(300_000));
    });
    expect(out).toContain('too many tags');
    expect(ms).toBeLessThan(500);
  });

  it('shows a draft too deep to write back as a refusal, rather than breaking mid-answer', () => {
    expect(() => disarmedDraft('<div>'.repeat(20_000))).not.toThrow();
  });

  it('leaves what a draft needs for its look', () => {
    const out = disarmedDraft(
      '<!doctype html><head><link rel="stylesheet" href="/a.css"><link rel="icon" href="/i.png"><meta charset="utf-8"><meta name="viewport" content="width=1"></head><body><h1 class="x">Hi &amp; bye</h1></body>',
    );
    expect(relsOf(out)).toEqual(['stylesheet', 'icon']);
    expect(out).toContain('<meta charset="utf-8">');
    expect(out).toContain('name="viewport"');
    expect(out).toContain('<h1 class="x">Hi &amp; bye</h1>');
    expect(out.toLowerCase()).toContain('<!doctype html>');
  });

  it('checks what comes out, for markup that parses differently once written back', () => {
    const out = disarmedDraft(
      '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;link rel=prerender href=https://evil/&gt;">',
    );
    expect(relsOf(out)).toEqual([]);
    expect(disarmedDraft(out)).toBe(out);
  });
});

/** What would run, as a browser parses the page: script elements, handlers and `javascript:` addresses. */
const runningAttributes = (attrs: { name: string; value: string }[]) =>
  attrs.flatMap((a) => {
    if (a.name.toLowerCase().startsWith('on')) return [a.name];
    // An animation's `values` is a list, and any item of it can be the address it sets.
    const items = a.name === 'values' ? a.value.split(';') : [a.value];
    return items.some(runsScript) && a.name !== 'title' ? [`${a.name}=${a.value}`] : [];
  });

function whatRuns(html: string): string[] {
  const found: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeName === 'script') found.push('script');
    if ('attrs' in node) found.push(...runningAttributes(node.attrs));
    if ('childNodes' in node) node.childNodes.forEach(visit);
    if ('content' in node) visit(node.content);
  };
  visit(parse(html));
  return found;
}

const scriptless = (html: string) => disarmedDraft(html, { scripts: true });

describe('disarmedDraft with scripts taken out', () => {
  it.each([
    ['in the head', '<html><head><script src="/other-site/x.js"></script></head><body>Hi</body></html>'],
    ['in the body', '<p>Hi</p><script>fetch("https://evil/")</script>'],
    ['inside a template', '<template><script>1</script><img src=x onerror=alert(1)></template>'],
    ['inside an SVG', '<svg><script href="/x.js"></script><SCRIPT>1</SCRIPT><a xlink:href="javascript:1">a</a></svg>'],
    [
      'in an SVG that sets an href',
      '<svg><a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a></svg>',
    ],
    [
      'in an SVG animation, past the first of its values',
      '<svg><a><animate attributeName="href" values="#a; javascript:alert(1)" dur="1s"/><text>x</text></a></svg>',
    ],
    ['as a handler', '<img src="x" onerror="alert(1)"><body onload="1"><div ONCLICK="1">x</div>'],
    ['as a link', '<a href="jAvAsCrIpT:alert(1)">a</a><a href=" \tjava&#x09;script:alert(1)">b</a>'],
    ['as a form', '<form action="javascript:1"><button formaction="javascript:2">Go</button></form>'],
    ['in an iframe', '<iframe src="javascript:1"></iframe>'],
    [
      'only after one round of writing out and reading back',
      '<form><math><mtext></form><form><mglyph><style></math><script>alert(1)</script>',
    ],
    [
      'only after one round, in a textarea in an SVG',
      '<math><mi><table><mglyph><svg><mtext><textarea><path id="</textarea><script>alert(1)</script>">',
    ],
    [
      'only after one round, as a handler',
      '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=alert(1)&gt;">',
    ],
  ])('runs nothing of a draft with a script %s', (_, html) => {
    const out = scriptless(html);
    expect(whatRuns(out)).toEqual([]);
    expect(scriptless(out)).toBe(out);
  });

  it('keeps the rest of the page as it was', () => {
    const out = scriptless('<p class="on">One <a href="/next" title="javascript: the good parts">next</a></p>');
    expect(out).toContain('<p class="on">One <a href="/next" title="javascript: the good parts">next</a></p>');
  });

  it('is not what the canvas serves, which leaves scripts to its policy', () => {
    const html = '<p onclick="1">Hi</p><script>1</script>';
    expect(disarmedDraft(html)).toContain('<script>1</script>');
    expect(disarmedDraft(html)).toContain('onclick="1"');
  });
});

it.each([
  ['javascript:1', true],
  ['JAVASCRIPT:1', true],
  [' \u0001javascript:1', true],
  ['java\tscr\nipt:1', true],
  ['/javascript:1', false],
  ['https://x/javascript:1', false],
])('reads %s as running script: %s', (url, runs) => {
  expect(runsScript(url)).toBe(runs);
});

describe('a draft with <plaintext>', () => {
  const ATTACK = '<script>window.ran = 1</script><img src=x onerror="window.ran = 2">';
  const cases: [string, string][] = [
    ['markup after the tag', `<p>Before</p><plaintext><b>bold</b>\n<p>after</p>${ATTACK}</body></html>`],
    ['the tag inside a table', `<table><tr><td>cell<plaintext>${ATTACK}</td></tr></table>`],
    ['an uppercase tag', `<PLAINTEXT>${ATTACK}<B>x</B>`],
    ['a leading line break', '<plaintext>\n\nline'],
    ['several leading line breaks', '<plaintext>\n\n\n\n\n\nline'],
    ['an attribute', `<plaintext class="a" data-x="1">${ATTACK}`],
  ];

  it.each(cases)('is shown, not given up on, with %s', (_, html) => {
    expect(disarmedDraft(html)).not.toContain('couldn’t be shown');
  });

  it.each(cases)('writes out the same bytes when written again, with %s', (_, html) => {
    const once = disarmedDraft(html);
    expect(disarmedDraft(once)).toBe(once);
    const published = disarmedDraft(html, { scripts: true, head: () => [] });
    expect(disarmedDraft(published, { scripts: true, head: () => [] })).toBe(published);
  });

  it.each(cases)('becomes a <pre> with the same text, and no tag in it is alive, with %s', (_, html) => {
    const doc = parse(disarmedDraft(html, { scripts: true }));
    const tags: string[] = [];
    const visit = (node: Node) => {
      if ('tagName' in node) tags.push(node.tagName);
      if ('childNodes' in node) node.childNodes.forEach(visit);
      if ('content' in node) visit(node.content);
    };
    visit(doc);
    expect(tags).not.toContain('plaintext');
    expect(tags).not.toContain('script');
    expect(tags).not.toContain('img');
    expect(tags).toContain('pre');
  });

  it('shows the text as it was written, line breaks included', () => {
    const text = (html: string) => {
      const pre: string[] = [];
      const visit = (node: Node) => {
        if ('tagName' in node && node.tagName === 'pre') pre.push(textOf(node));
        if ('childNodes' in node) node.childNodes.forEach(visit);
        if ('content' in node) visit(node.content);
      };
      visit(parse(html));
      return pre;
    };
    const textOf = (node: Node): string =>
      'value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(textOf).join('') : '';
    expect(text(disarmedDraft('<plaintext><b>x</b> & y\n<i>z'))).toEqual(['<b>x</b> & y\n<i>z']);
    expect(text(disarmedDraft('<plaintext>\nline'))).toEqual(['\nline']);
    expect(text(disarmedDraft('<plaintext>\n\n\n\n\n\nline'))).toEqual(['\n\n\n\n\n\nline']);
  });
});

describe('a page of lone surrogates', () => {
  // parse5 7 throws "Invalid code point" on a low surrogate with no high one before it.
  it('is made safe and served', () => {
    const lone = '\uDC00'.repeat(50_000);
    expect(disarmedDraft(`<p>${lone}</p>`)).toContain(`<p>${lone}</p>`);
  });
});
