import { useState } from 'react';
import { ReloadIcon, ResetIcon } from './icons.tsx';
import { TokenValue } from './TokenFields.tsx';
import { followsNote, groupRows, omittedNotice, searchRows } from './tokenRows.ts';
import type { TokensApi } from './useTokens.ts';

type Props = Pick<TokensApi, 'rows' | 'omitted' | 'loaded' | 'refresh' | 'set' | 'reset'>;

/**
 * The design tokens of the page, in the panel while nothing is chosen: each custom property the page declares on its
 * root, as a colour, a size or text, with a search. A change shows in every screen at once and is kept as an edit.
 */
export function TokensPanel({ rows, omitted, loaded, refresh, set, reset }: Props) {
  const [query, setQuery] = useState('');
  const found = searchRows(rows, query);
  const groups = groupRows(found);
  return (
    <section className="tokens" aria-label="Design tokens">
      <header className="tokens-head">
        <h3>Tokens {rows.length > 0 && <span className="count">{rows.length}</span>}</h3>
        <button
          type="button"
          className="icon"
          onClick={refresh}
          title="Read the page’s tokens again"
          aria-label="Refresh tokens"
        >
          <ReloadIcon />
        </button>
      </header>
      {rows.length > 0 && (
        <>
          <input
            type="search"
            className="tokens-search"
            placeholder="Search tokens"
            aria-label="Search tokens"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <p className="tokens-note">One value for each token: it shows in every screen and every theme.</p>
        </>
      )}
      {omitted > 0 && <p className="tokens-note tokens-omitted">{omittedNotice(omitted)}</p>}
      {!loaded && <p className="tokens-empty">Reading the page…</p>}
      {loaded && rows.length === 0 && <p className="tokens-empty">This page declares no tokens.</p>}
      {rows.length > 0 && found.length === 0 && <p className="tokens-empty">No tokens match “{query.trim()}”.</p>}
      {groups.map((g) => (
        <section key={g.group} aria-label={g.label}>
          <h4 className="tokens-group">{g.label}</h4>
          <ul className="token-list">
            {g.rows.map((row) => (
              <li key={row.name} className={row.edited ? 'is-edited' : undefined}>
                <span className="token-name" title={row.name}>
                  {row.name}
                </span>
                <TokenValue row={row} onChange={(value) => set(row.name, value)} />
                <button
                  type="button"
                  className="icon token-reset"
                  onClick={() => reset(row.name)}
                  disabled={!row.edited}
                  title={row.edited ? `Back to ${row.original}` : 'Not changed'}
                  aria-label={`Reset ${row.name}`}
                >
                  <ResetIcon />
                </button>
                {row.follows && !row.edited && (
                  <span className="token-follows" title={followsNote(row.follows)}>
                    {row.follows}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
