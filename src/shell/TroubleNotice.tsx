/** Said over the board when an action couldn't be done: it fades by itself, or goes when it's dismissed. */
export function TroubleNotice({ text, dismiss }: { text: string; dismiss: () => void }) {
  return (
    <div className="app-down" role="alert">
      <span>{text}</span>
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}
