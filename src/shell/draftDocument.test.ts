// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { withContent } from './draftDocument.ts';

const SOURCE = `<!doctype html><html><head><title>t</title></head><body>
<main><h1 class="big">Plans</h1><p>Hello <b>you</b></p></main></body></html>`;

describe('withContent', () => {
  it('changes the one element, and keeps the rest of the page', () => {
    const out = withContent(SOURCE, [0, 0], 'Plans', 'Pricing') as string;
    expect(out.startsWith('<!doctype html>')).toBe(true);
    expect(out).toContain('<h1 class="big">Pricing</h1>');
    expect(out).toContain('<title>t</title>');
    expect(out).toContain('Hello <b>you</b>');
  });

  it('keeps inline markup it was given', () => {
    expect(withContent(SOURCE, [0, 1], 'Hello you', 'Hi <b>there</b>')).toContain('<p>Hi <b>there</b></p>');
  });

  it("refuses when the element isn't there or holds something else", () => {
    expect(withContent(SOURCE, [0, 5], 'Plans', 'x')).toBeNull();
    expect(withContent(SOURCE, [0, 0], 'Something a script wrote', 'x')).toBeNull();
  });
});
