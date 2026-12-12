import type { SaveConflict } from './useSavedBoard.ts';

/**
 * Said when the project's board was saved by another tab (or another canvas) after this tab loaded it: this tab's
 * changes aren't saved until the person picks, rather than the last save silently winning.
 */
export function BoardConflictNotice({ reload, keepMine }: SaveConflict) {
  return (
    <div className="app-down app-moved" role="alert">
      <span>This board was saved somewhere else since you opened it, so your changes here aren't saved.</span>
      <button type="button" onClick={reload}>
        Reload
      </button>
      <button type="button" onClick={keepMine}>
        Keep mine
      </button>
      <span className="app-down-output">
        Reload opens the saved board and drops what you changed here. Keep mine saves this board over it.
      </span>
    </div>
  );
}
