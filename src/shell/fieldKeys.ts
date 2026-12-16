/** What a key does in a number field: its own words, so the field only acts on them. */
export type FieldKey = 'commit' | 'cancel' | 'menu' | { arrow: 1 | -1; alt: boolean; shift: boolean } | null;

export function fieldKey(e: Pick<KeyboardEvent, 'key' | 'altKey' | 'shiftKey'>): FieldKey {
  if (e.key === 'Enter') return 'commit';
  if (e.key === 'Escape') return 'cancel';
  if (e.key === 'ArrowDown' && e.altKey) return 'menu';
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    return { arrow: e.key === 'ArrowUp' ? 1 : -1, alt: e.altKey, shift: e.shiftKey };
  }
  return null;
}
