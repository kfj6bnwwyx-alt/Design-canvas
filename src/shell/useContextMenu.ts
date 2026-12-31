import { useCallback, useState } from 'react';
import type { CanvasItem } from '../model/board.ts';
import type { MenuAt } from './contextMenu.ts';

export interface ContextMenuApi {
  /** The board's right-click menu, while it's open. */
  menu: MenuAt | null;
  /**
   * Open it: what it's for is selected first, as a right-click in any editor does. Not when a screen asked for it, which
   * its page could have: that waits until the person takes the menu up, so a page can't make its screen the target of
   * the board's keys (Delete) on its own.
   */
  openMenu: (at: MenuAt) => void;
  /** The person took up a menu a screen opened: now what it's for is selected. */
  takeUpMenu: () => void;
  closeMenu: () => void;
}

/** The right-click menu's state. What's in it is the board's actions (contextMenu.ts, BoardMenu.tsx). */
export function useContextMenu(
  selectItem: (item: CanvasItem) => void,
  selected: CanvasItem | null,
  /** Ends a glide of the board where it is: the menu closes when the board moves under it (ContextMenu.tsx). */
  stopBoard: () => void,
): ContextMenuApi {
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  return {
    menu,
    openMenu: (at) => {
      stopBoard();
      if (at.item && !at.fromScreen) selectItem(at.item);
      setMenu(at.fromScreen ? { ...at, before: selected } : at);
    },
    takeUpMenu: () => {
      if (menu?.item) selectItem(menu.item);
    },
    closeMenu,
  };
}
