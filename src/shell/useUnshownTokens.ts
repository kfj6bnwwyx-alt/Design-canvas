import { useEffect } from 'react';
import { ADDED_UNUSED } from '../model/addedCheck.ts';
import type { Edit } from '../shared/edit.ts';
import type { EditsApi } from './useEdits.ts';

/** Takes a new token's preview off once a page declares it: from then on the page's own value is what should show. */
export function useUnshownTokens(
  { edits, clearPreview }: Pick<EditsApi, 'edits' | 'clearPreview'>,
  sent: Record<string, Edit>,
  declared: (name: string) => boolean,
  /** Changes as a page is seen to declare something new. */
  learned: number,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the functions read what is current as they are called
  useEffect(() => {
    for (const t of edits) {
      const token = t.edit.token;
      if (token?.added && sent[t.edit.id]?.reason === ADDED_UNUSED && declared(token.name)) clearPreview(t);
    }
  }, [edits, sent, learned]);
}
