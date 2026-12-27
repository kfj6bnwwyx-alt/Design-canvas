import { useEffect, useState } from 'react';
import { parseStories, type Story } from '../shared/stories.ts';

/**
 * The target's stories, asked for each time the Add menu opens and kept until the next answer, so the menu has its row
 * at once after the first time. None where the target isn't a Storybook, or it can't be told.
 */
export function useStories(asking: boolean): Story[] {
  const [stories, setStories] = useState<Story[]>([]);
  useEffect(() => {
    if (!asking) return;
    let current = true;
    fetch('/__canvas/api/stories')
      .then((r) => r.json())
      .then((body) => current && setStories(parseStories(body)))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [asking]);
  return stories;
}
