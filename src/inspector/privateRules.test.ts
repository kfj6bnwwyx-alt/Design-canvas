// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { ruleWithoutPrivate } from './privateRules.ts';

it('quiets a rule for what is marked alone, whatever state it leaves out', () => {
  document.body.innerHTML = '<p id="jane" data-private>Jane</p><p class="open">Hi</p>';
  const rule = (selectorText: string) =>
    ({ selectorText, cssText: `${selectorText} { content: "Jane Doe"; }` }) as unknown as CSSRule;
  const written = (s: string) => ruleWithoutPrivate(rule(s), document, false);
  expect(written('p[data-private]:not(:hover)::after')).not.toContain('Jane');
  expect(written('#jane:not(:hover)::after')).not.toContain('Jane');
  expect(written('#jane:is(:hover, :focus)::after')).not.toContain('Jane');
  expect(written('.open:not(:hover)::after')).toContain('Jane Doe');
});
