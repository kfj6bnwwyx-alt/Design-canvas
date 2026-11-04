/** What a key does in a comment's text box. */
export type MentionKey =
  | { do: 'move'; step: 1 | -1 }
  | { do: 'pick' }
  | { do: 'close-list' }
  | { do: 'submit' }
  | { do: 'escape' }
  | null;

interface Key {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
}

/** While the suggestions are open they have first call on the keys; ⌘↵ posts either way. */
export function mentionKey(e: Key, listOpen: boolean): MentionKey {
  const command = e.metaKey || e.ctrlKey;
  if (listOpen) {
    if (e.key === 'ArrowDown') return { do: 'move', step: 1 };
    if (e.key === 'ArrowUp') return { do: 'move', step: -1 };
    if ((e.key === 'Enter' && !command) || e.key === 'Tab') return { do: 'pick' };
    if (e.key === 'Escape') return { do: 'close-list' };
  }
  if (e.key === 'Enter' && command) return { do: 'submit' };
  return e.key === 'Escape' ? { do: 'escape' } : null;
}
