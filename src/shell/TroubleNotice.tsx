/**
 * One line over the board: an action that couldn't be done, which fades by itself or goes when it's dismissed, or,
 * with no `dismiss`, a state that goes by itself when it's over (saves failing, `saveNotice`).
 */
export function TroubleNotice({ text, dismiss }: { text: string; dismiss?: () => void }) {
  return (
    <div className="app-down" role={dismiss ? 'alert' : 'status'}>
      <span>{text}</span>
      {dismiss && (
        <button type="button" onClick={dismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
