import { scopeNote, type TokenRow } from './tokenRows.ts';

/** Under a token's name: the theme whose value the row shows (and a change edits), or the themes that set the token too. */
export function TokenScope({ row }: { row: Pick<TokenRow, 'scope' | 'alsoIn'> }) {
  const note = scopeNote(row);
  if (!note) return null;
  return (
    <span className="token-scope" title={note.title}>
      {note.text}
    </span>
  );
}
