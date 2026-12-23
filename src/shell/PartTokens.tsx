import type { PartReport, PartToken } from '../shared/partTokens.ts';
import { moreNotice, paintOf, partKey, searchParts, startsOpen } from './partRows.ts';

/**
 * The tokens the page declares on part of itself, under the page's own: where each is set and what it is there. Only to
 * be read, since such a token means nothing outside the elements its rule reaches.
 */
export function PartTokens({ parts, query }: { parts: PartReport; query: string }) {
  const found = searchParts(parts.list, query);
  if (!found.length) return null;
  return (
    <details className="part-tokens" open={startsOpen(parts.list.length, query)}>
      <summary className="tokens-group">
        On part of the page <span className="count">{found.length}</span>
      </summary>
      <p className="tokens-note">
        Set by a rule of their own, for the elements it matches. To be read, not changed here.
      </p>
      {parts.more && <p className="tokens-note">{moreNotice(parts.more)}</p>}
      <ul className="part-list" aria-label="Tokens on part of the page">
        {found.map((t) => (
          <PartItem key={partKey(t)} token={t} />
        ))}
      </ul>
    </details>
  );
}

function PartItem({ token }: { token: PartToken }) {
  const paint = paintOf(token);
  return (
    <li>
      <span className="token-name" title={token.name}>
        {token.name}
      </span>
      <span className="token-scope" title={`Set in ${token.selector}`}>
        In {token.selector}
      </span>
      <span className="part-value" title={token.declared}>
        {paint && <span className="token-swatch" style={{ background: paint }} />}
        <span className="part-text">{token.value ?? token.declared}</span>
      </span>
      {token.value && (
        <span className="token-follows" title={`Declared as ${token.declared}`}>
          {token.declared}
        </span>
      )}
    </li>
  );
}
