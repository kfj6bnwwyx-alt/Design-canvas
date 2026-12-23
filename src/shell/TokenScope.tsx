import { scopeNote, type TokenRow, widthsNote } from './tokenRows.ts';

/** Under a token's name: the theme or body rule whose value the row shows (and a change edits), the themes that set it too, and the widths it has another value at. */
export function TokenScope({ row }: { row: Pick<TokenRow, 'scope' | 'alsoIn' | 'onBody' | 'alsoOnBody' | 'media'> }) {
  const theme = scopeNote(row);
  const widths = widthsNote(row);
  return (
    <>
      {theme && (
        <span className="token-scope" title={theme.title}>
          {theme.text}
        </span>
      )}
      {widths && (
        <span className="token-scope token-widths" title={widths.title}>
          {widths.text}
        </span>
      )}
    </>
  );
}
