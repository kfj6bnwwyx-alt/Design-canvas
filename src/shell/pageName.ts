import { createContext, useContext } from 'react';
import type { FrameModel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import { samePage } from '../shared/paths.ts';

type Named = Pick<FrameModel, 'path' | 'name' | 'variant'>;

/**
 * What a person calls a page: a page of the app is its address, a draft is its screen's name, or its file's name when
 * no screen that isn't a variant gives it one. For what the shell shows only: pages are still compared by address.
 */
export function pageName(page: string, frames: readonly Named[]): string {
  const slug = draftSlug(page);
  if (slug === null) return page;
  const named = frames.find((f) => !f.variant && f.name?.trim() && samePage(f.path, page));
  return `Draft · ${named?.name?.trim() ?? slug}`;
}

/** How the shell's panels say a page, by the board's screens. */
export const PageNameContext = createContext<(page: string) => string>((page) => pageName(page, []));

export const usePageName = () => useContext(PageNameContext);
