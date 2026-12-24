import type { FileValue } from '../shared/context.ts';
import { searchValues, valuePaint } from './fileValueRows.ts';
import { startsOpen } from './partRows.ts';

const FROM = { tailwind: 'Tailwind config', sass: 'Sass' } as const;

/**
 * What the project's files set that the page shows no custom property for: a Tailwind 3 config's theme and Sass
 * variables, as written. Only to be read, since changing one means editing the source.
 */
export function FileValues({ values, query }: { values: readonly FileValue[]; query: string }) {
  const found = searchValues(values, query);
  if (!found.length) return null;
  return (
    <details className="part-tokens file-values" open={startsOpen(values.length, query)}>
      <summary className="tokens-group">
        In the project’s files <span className="count">{found.length}</span>
      </summary>
      <p className="tokens-note">As written in its Tailwind config or Sass. To be read, not changed here.</p>
      <ul className="part-list" aria-label="Values in the project’s files">
        {found.map((v) => {
          const paint = valuePaint(v.value);
          return (
            <li key={`${v.from} ${v.name}`}>
              <span className="token-name" title={v.name}>
                {v.name}
              </span>
              <span className="token-scope">{FROM[v.from]}</span>
              <span className="part-value" title={v.value}>
                {paint && <span className="token-swatch" style={{ background: paint }} />}
                <span className="part-text">{v.value}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
