import { describe, expect, it } from 'vitest';
import { disarmedDraft } from './draftHtml.ts';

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
    const start = Date.now();
    const out = disarmedDraft('<div>'.repeat(300_000));
    expect(out).toContain('too many tags');
    expect(Date.now() - start).toBeLessThan(500);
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
