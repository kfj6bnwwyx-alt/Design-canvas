import { describe, expect, it } from 'vitest';
import { docInfo } from '../shared/docs.ts';
import { docTitles } from './useBoardReports.ts';

describe('docTitles', () => {
  it('names each document by its title, for get_board_notes', () => {
    const docs = { 'pricing-brief': docInfo('pricing-brief', '---\ntitle: Pricing brief\n---\n', '') };
    expect(docTitles(docs)).toEqual({ 'pricing-brief': 'Pricing brief' });
  });
});
