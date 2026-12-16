import { plural } from '../shared/text.ts';
import type { SaveConflict } from './useSavedBoard.ts';

/**
 * Said when the project's board was saved by another tab (or another canvas) after this tab loaded it and the two can't
 * be put together without choosing: this tab's changes aren't saved until the person picks, rather than the last save
 * silently winning.
 */
export function BoardConflictNotice({ reload, keepMine, keepBoth, things }: SaveConflict) {
  return (
    <div className="app-down app-moved" role="alert">
      <span>
        This board was saved somewhere else since you opened it
        {things > 0 ? `, and ${plural(things, 'thing')} changed in both` : ''}, so your changes here aren't saved.
      </span>
      {keepBoth && (
        <button type="button" onClick={keepBoth}>
          Keep both
        </button>
      )}
      <button type="button" onClick={reload}>
        Reload
      </button>
      <button type="button" onClick={keepMine}>
        Keep mine
      </button>
      <span className="app-down-output">
        {keepBoth ? 'Keep both adds the other changes and keeps your value where the two differ. ' : ''}Reload opens the
        saved board and drops what you changed here. Keep mine saves this board over it.
      </span>
    </div>
  );
}
