import { scopeNote, type TokenRow, widthsNote } from './tokenRows.ts';

/** Under a token's name: the theme or body rule whose value the row shows (and a change edits), the themes that set it too, and what it is declared as at some widths, to be read. */
export function TokenScope({
  row,
}: {
  row: Pick<TokenRow, 'scope' | 'alsoIn' | 'onBody' | 'alsoOnBody' | 'media' | 'mediaValues'>;
}) {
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
        <span className="token-widths">
          {widths.lines.map((line) => (
            <span key={line.media} className="token-scope token-width" title={`${line.text}. ${widths.title}`}>
              {line.text}
            </span>
          ))}
        </span>
      )}
    </>
  );
}
