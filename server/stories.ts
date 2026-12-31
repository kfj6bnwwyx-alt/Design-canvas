// The stories a Storybook target lists in its index.json, for planning them as screens. A target that isn't one has no
// such index, and gives none; one that couldn't be asked is told apart from it.

import { isStoryIndex, parseStoryIndex, type Story } from '../src/shared/stories.ts';
import type { SuggesterOptions } from './pageSuggestions.ts';
import type { AppFetch } from './publish/appFetch.ts';

const parsed = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
};

/** What the app answered when it was asked for its stories. */
export interface StoryRead {
  stories: Story[];
  /** It is a Storybook; null where that couldn't be told. */
  storybook: boolean | null;
  /** Why it couldn't. */
  why?: string;
}

/** Another app than a Storybook has no such file, and says so or answers with a page of its own. */
const isNotThere = (status: number | undefined): boolean => status !== undefined && status < 500;

export function storyIndexReader(o: { app: SuggesterOptions['app']; fetchApp: AppFetch }): () => Promise<StoryRead> {
  return async () => {
    const at = o.app();
    if (!at) return { stories: [], storybook: false };
    const got = await o.fetchApp(new URL('/index.json', at.live.origin).href, 'asset');
    if ('why' in got) {
      return isNotThere(got.status)
        ? { stories: [], storybook: false }
        : { stories: [], storybook: null, why: got.why };
    }
    const index = parsed(got.bytes);
    if (index === undefined && /json/i.test(got.type ?? '')) {
      return { stories: [], storybook: null, why: 'its index of them is broken' };
    }
    return { stories: parseStoryIndex(index), storybook: isStoryIndex(index) };
  };
}

/** The stories alone. It fails where they couldn't be read, so that nobody takes that for there being none. */
export const storiesOf = (read: () => Promise<StoryRead>) => async (): Promise<Story[]> => {
  const { stories, why } = await read();
  if (why) throw new Error(why);
  return stories;
};
