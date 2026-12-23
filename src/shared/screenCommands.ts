// Claude tidying the board over MCP: taking screens off it and laying them out to be looked at.

import { isObject } from './guards.ts';
import { isPath } from './paths.ts';

export interface RemoveScreensRequest {
  /** Left out when `name` says which screen. */
  page?: string;
  /** Only the screen at this size; every size if left out. */
  device?: string;
  /** One screen, by the name list_screens gives it. */
  name?: string;
  /** The same screen as the open canvas knows it, in what the server sends it. */
  frameId?: string;
}

export const ARRANGE_BY = ['page', 'device'] as const;

export interface ArrangeRequest {
  /** What a row is: one page at each size, or one size of each page. */
  by: (typeof ARRANGE_BY)[number];
  /** The pages in the order to show them. Others follow, in the order they're on the board. */
  pages?: string[];
  /** Hide the toolbar and panel, to show the board to people. */
  hideControls?: boolean;
}

export function parseRemoveScreens(data: unknown): RemoveScreensRequest | null {
  if (!isObject(data) || !isPath(data.page)) return null;
  return {
    page: data.page,
    ...(typeof data.device === 'string' && { device: data.device }),
    ...(typeof data.frameId === 'string' && { frameId: data.frameId }),
  };
}

export function parseArrange(data: unknown): ArrangeRequest | null {
  if (!isObject(data)) return null;
  const pages = Array.isArray(data.pages) ? data.pages.filter(isPath) : [];
  return {
    by: data.by === 'device' ? 'device' : 'page',
    ...(pages.length > 0 && { pages }),
    ...(data.hideControls === true && { hideControls: true }),
  };
}
