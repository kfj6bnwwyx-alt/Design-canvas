import { describe, expect, it } from 'vitest';
import { docInfo } from '../shared/docs.ts';
import { footerOf, PREVIEW_CHARS, previewOf, withoutTitleHeading } from './docCards.ts';

describe('withoutTitleHeading', () => {
  it('drops a first heading that repeats the title', () => {
    expect(withoutTitleHeading('# Brief\n\nText', 'Brief')).toBe('Text');
    expect(withoutTitleHeading('\n## Brief ##\nText', 'Brief')).toBe('Text');
  });

  it('keeps any other heading, and text that starts without one', () => {
    expect(withoutTitleHeading('# Goals\n- a', 'Brief')).toBe('# Goals\n- a');
    expect(withoutTitleHeading('Text\n# Brief', 'Brief')).toBe('Text\n# Brief');
  });
});

describe('a card', () => {
  it('previews the body under the frontmatter, cut short', () => {
    const info = docInfo('brief', `---\ntitle: Brief\n---\n\n# Goals\n${'x'.repeat(PREVIEW_CHARS * 2)}`, '');
    const preview = previewOf(info);
    expect(preview.startsWith('# Goals\n')).toBe(true);
    expect(preview).toHaveLength(PREVIEW_CHARS);
  });

  it('does not show a title taken from the first heading twice', () => {
    expect(previewOf(docInfo('brief', '# Pricing\n\nText', ''))).toBe('Text');
  });

  it('says what pages it is about, or where its file is', () => {
    expect(footerOf('brief', docInfo('brief', '---\nabout: /pricing, /checkout\n---\nx', ''))).toBe(
      'About /pricing, /checkout',
    );
    expect(footerOf('brief', undefined)).toBe('.canvas/docs/brief.md');
  });
});
