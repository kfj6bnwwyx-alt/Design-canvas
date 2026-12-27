// The stories a Storybook target lists in its index.json, for planning them as screens. A target that isn't one has no
// such index, and gives none.

import { parseStoryIndex, type Story } from '../src/shared/stories.ts';
import type { SuggesterOptions } from './pageSuggestions.ts';
import type { AppFetch } from './publish/appFetch.ts';

const parsed = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
};

export function storyReader(o: { app: SuggesterOptions['app']; fetchApp: AppFetch }): () => Promise<Story[]> {
  return async () => {
    const at = o.app();
    if (!at) return [];
    const got = await o.fetchApp(new URL('/index.json', at.live.origin).href, 'asset');
    return 'why' in got ? [] : parseStoryIndex(parsed(got.bytes));
  };
}
