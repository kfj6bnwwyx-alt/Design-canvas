import { useEffect, useRef, useState } from 'react';
import type { FileValue } from '../shared/context.ts';
import { FileValues } from './FileValues.tsx';
import { searchValues } from './fileValueRows.ts';
import { ReloadIcon, ResetIcon } from './icons.tsx';
import { PartTokens } from './PartTokens.tsx';
import { searchParts } from './partRows.ts';
import { TokenValue } from './TokenFields.tsx';
import { TokenLink } from './TokenLink.tsx';
import { TokenPointer } from './TokenPointer.tsx';
import { TokenScope } from './TokenScope.tsx';
import { takeTokenJump } from './tokenJump.ts';
import { linkChoices, offersLink } from './tokenLinks.ts';
import { followsNote, groupRows, omittedNotice, searchRows, unreadableNotice } from './tokenRows.ts';
import type { TokensApi } from './useTokens.ts';

type Props = Pick<
  TokensApi,
  'rows' | 'omitted' | 'unreadable' | 'parts' | 'loaded' | 'refresh' | 'set' | 'reset' | 'follow'
> & {
  /** The panel it is in shows: in a closed one the page is not followed. */
  onScreen: boolean;
  /** What the project's files set where the page has no custom property. */
  fileValues: readonly FileValue[];
};

/** What the panel says when the page declares nothing it can change. */
const noTokens = (parts: number): string =>
  parts > 0 ? 'This page declares no tokens on its root or body.' : 'This page declares no tokens.';

/**
 * The design tokens of the page, in the panel while nothing is chosen: each custom property the page declares on its
 * root, as a colour, a size or text, with a search. A change shows in every screen at once and is kept as an edit.
 */
export function TokensPanel({
  rows,
  omitted,
  unreadable,
  parts,
  loaded,
  refresh,
  set,
  reset,
  follow,
  fileValues,
  onScreen,
}: Props) {
  const [query, setQuery] = useState('');
  // While the list shows, a page that changes its own theme is read again (`follow-root`).
  // What changed while the panel was off screen is read as it comes back.
  const missed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: following starts as the list shows and ends as it goes
  useEffect(() => {
    if (!onScreen) {
      missed.current = true;
      return;
    }
    if (missed.current) refresh();
    return follow();
  }, [onScreen]);
  const [going, setGoing] = useState<string | null>(null);
  const list = useRef<HTMLElement>(null);
  // To the row of the token another points at: the search is cleared if it hides it, then its field takes the focus.
  useEffect(() => {
    if (going === null) return;
    const item = Array.from(list.current?.querySelectorAll<HTMLElement>('li[data-token]') ?? []).find(
      (li) => li.dataset.token === going,
    );
    item?.scrollIntoView({ block: 'nearest' });
    item?.querySelector<HTMLElement>('input, button:not(.token-reset)')?.focus();
    if (item) setGoing(null);
  }, [going]);
  const goTo = (name: string) => {
    setQuery('');
    setGoing(name);
  };
  // Asked for from a component's page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: taken as the list is drawn
  useEffect(() => {
    const name = takeTokenJump();
    if (name) goTo(name);
  }, []);
  const names = new Set(rows.map((r) => r.name));
  const found = searchRows(rows, query);
  const groups = groupRows(found);
  const count = rows.length + parts.list.length + fileValues.length;
  const matches = found.length + searchParts(parts.list, query).length + searchValues(fileValues, query).length;
  return (
    <section className="tokens" aria-label="Design tokens" ref={list}>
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
      {count > 0 && (
        <input
          type="search"
          className="tokens-search"
          placeholder="Search tokens"
          aria-label="Search tokens"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {rows.length > 0 && (
        <p className="tokens-note">
          A change shows in every screen. A token a theme sets again is edited for the theme that is showing.
        </p>
      )}
      {omitted > 0 && <p className="tokens-note tokens-omitted">{omittedNotice(omitted)}</p>}
      {unreadable.length > 0 && <p className="tokens-note tokens-unreadable">{unreadableNotice(unreadable)}</p>}
      {!loaded && <p className="tokens-empty">Reading the page…</p>}
      {loaded && rows.length === 0 && <p className="tokens-empty">{noTokens(parts.list.length)}</p>}
      {count > 0 && matches === 0 && <p className="tokens-empty">No tokens match “{query.trim()}”.</p>}
      {groups.map((g) => (
        <section key={g.group} aria-label={g.label}>
          <h4 className="tokens-group">{g.label}</h4>
          <ul className="token-list">
            {g.rows.map((row) => (
              <li key={row.name} className={row.edited ? 'is-edited' : undefined} data-token={row.name}>
                <span className="token-name" title={row.name}>
                  {row.name}
                </span>
                <TokenScope row={row} />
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
                {offersLink(row) && (
                  <TokenLink row={row} choices={linkChoices(row, rows)} onChange={(value) => set(row.name, value)} />
                )}
                {row.pointsAt ? (
                  <TokenPointer
                    row={{ ...row, pointsAt: row.pointsAt }}
                    listed={names.has(row.pointsAt)}
                    onChange={(value) => set(row.name, value)}
                    onGo={goTo}
                  />
                ) : (
                  row.follows &&
                  !row.edited && (
                    <span className="token-follows" title={followsNote(row.follows)}>
                      {row.follows}
                    </span>
                  )
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <PartTokens parts={parts} query={query} />
      <FileValues values={fileValues} query={query} />
    </section>
  );
}
