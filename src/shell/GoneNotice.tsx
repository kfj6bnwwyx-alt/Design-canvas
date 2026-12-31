import type { Said } from '../model/goneSay.ts';

/** On an edit whose element is gone: asks what happened, since the canvas can't tell. Nothing is decided without an answer. */
export function GoneNotice({ onSay }: { onSay: (said: Said) => void }) {
  return (
    <fieldset className="edit-gone" aria-label="Was the element removed on purpose?">
      <p>Was the element removed on purpose?</p>
      <button type="button" className="link-btn" onClick={() => onSay('removed')}>
        It was removed on purpose
      </button>
      <button type="button" className="link-btn" onClick={() => onSay('broken')}>
        Something went wrong
      </button>
    </fieldset>
  );
}
