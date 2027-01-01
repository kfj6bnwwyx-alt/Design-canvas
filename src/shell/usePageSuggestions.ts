import { useEffect, useState } from 'react';
import { type PageSuggestion, parseSuggestions } from '../shared/pageSuggestions.ts';
import { reading } from './pageKey.ts';

/** The pages the project names itself (its sitemap and route files), asked for when Add pages opens. None if it can't be told. */
export function usePageSuggestions(): PageSuggestion[] {
  const [pages, setPages] = useState<PageSuggestion[]>([]);
  useEffect(() => {
    let current = true;
    reading('/__canvas/api/pages')
      .then((body) => current && setPages(parseSuggestions(body)))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);
  return pages;
}
