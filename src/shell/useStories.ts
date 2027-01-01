import { type RefObject, useEffect, useState } from 'react';
import { isObject } from '../shared/guards.ts';
import { parseStories, type Story } from '../shared/stories.ts';
import { reading } from './pageKey.ts';

function passFocusOn(row: HTMLElement | null) {
  if (row && row === document.activeElement) (row.nextElementSibling as HTMLElement | null)?.focus();
}

const askServer = (): Promise<unknown> => reading('/__canvas/api/stories');

/** The target's stories: none where it isn't a Storybook. */
export const askStories = (): Promise<Story[]> => askServer().then(parseStories);

/** The same, or null where they couldn't be read, which isn't the same as there being none. */
export const askStoriesOrNot = (): Promise<Story[] | null> =>
  askServer().then(
    (said) => (isObject(said) && Array.isArray(said.stories) && !said.unread ? parseStories(said) : null),
    () => null,
  );

/**
 * The target's stories, asked for each time the Add menu opens and kept until the next answer, so the menu has its row
 * at once after the first time. None where the target isn't a Storybook, or it can't be told. `row` is the menu's row
 * for them: an answer that takes it away passes its focus to the next one first, or the arrow keys would go nowhere.
 */
export function useStories(asking: boolean, row: RefObject<HTMLElement | null>): Story[] {
  const [stories, setStories] = useState<Story[]>([]);
  useEffect(() => {
    if (!asking) return;
    let current = true;
    askStories()
      .then((next) => {
        if (!current) return;
        if (!next.length) passFocusOn(row.current);
        setStories(next);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [asking, row]);
  return stories;
}
