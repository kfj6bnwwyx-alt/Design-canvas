import { describe, expect, it } from 'vitest';
import { asChecked, publishedDraft } from './draftPage.ts';
import { withStyle } from './draftStyle.ts';

describe('withStyle', () => {
  it('puts the stylesheet last in the head, after the draft’s own', () => {
    const out = withStyle('<html><head><style>a{}</style></head><body>Hi</body></html>', '.h { gap: 1px !important; }');
    expect(out).toContain('<style>a{}</style><style data-canvas-unsent="">.h { gap: 1px !important; }</style></head>');
  });

  it('makes a head for a page without one, and changes nothing with no stylesheet', () => {
    expect(withStyle('<p>Hi</p>', '.h { gap: 1px !important; }')).toContain('<head><style data-canvas-unsent');
    expect(withStyle('<p>Hi</p>', '')).toBe('<p>Hi</p>');
  });

  it('survives publishing, which checks the page as written', () => {
    const published = publishedDraft(
      withStyle('<html><head></head><body>Hi</body></html>', '.h { gap: 1px !important; }'),
    );
    expect(published).toContain('data-canvas-unsent');
    expect(asChecked(published)).toBe(true);
  });
});
