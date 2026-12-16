import { menuCopy, menuPaste } from './systemClipboard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';

/** The board's actions with the menu's Copy and Paste going through the system clipboard too (systemClipboard.ts). */
export function useMenuClipboard(
  actions: BoardActionsApi,
  tell: (text: string) => void,
  project: string | null,
): BoardActionsApi {
  const parts = { copy: actions.copy, paste: actions.paste, project: () => project, tell };
  return {
    ...actions,
    copy: (item) => menuCopy(parts, item),
    paste: (at) => void menuPaste(parts, at),
  };
}
