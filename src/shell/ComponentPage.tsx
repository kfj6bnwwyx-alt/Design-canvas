import { type ReactNode, useEffect, useRef } from 'react';
import type { ComponentDetail, Part } from '../shared/components.ts';
import { CopyName } from './CopyName.tsx';
import { copyName, filesText, type Section, sections, usedText } from './componentsList.ts';

export interface PageProps {
  detail: ComponentDetail;
  /** Claude can be asked. */
  canAsk: boolean;
  /** The tokens the page on screen declares, which the Tokens list has. */
  tokens: ReadonlySet<string>;
  /** The screen that shows a page's address, or null. */
  screenOf: (route: string | undefined) => string | null;
  onBoard: {
    text: string;
    outlined: boolean;
    canOutline: boolean;
    onOutline: () => void;
    /** Null where there is none to go to. */
    onGo: (() => void) | null;
    /** *Edit component*: null where there is none to go to and no page to add. */
    onEdit: (() => void) | null;
  };
  onBack: () => void;
  onScreen: (frameId: string) => void;
  onToken: (name: string) => void;
  onDescribe: () => void;
  /** *Show on a sheet*, and what the sheet shows of it. */
  sheet?: ReactNode;
  /** *Explore options*, where Claude can be asked. */
  options?: ReactNode;
}

function PartRow({ part }: { part: Part }) {
  const said = usedText(part);
  return (
    <li>
      <span className="part-name">{part.name}</span>
      <span className="part-takes">
        {part.kind === 'variant' && part.values?.join(', ')}
        {part.kind === 'state' && 'on or off'}
        {part.fallback !== undefined && <span className="part-fallback"> starts as {part.fallback}</span>}
      </span>
      {said && <span className="part-used">{said}</span>}
    </li>
  );
}

function PartsSection({ section, tokens, onToken }: { section: Section } & Pick<PageProps, 'tokens' | 'onToken'>) {
  return (
    <section aria-label={section.title}>
      <h4>{section.title}</h4>
      {section.advice && <p className="components-note">{section.advice}</p>}
      <ul>
        {section.parts.map((part) => (
          <PartRow key={part.name} part={part} />
        ))}
        {section.tokens?.map((name) => (
          <li key={name}>
            {tokens.has(name) ? (
              <button type="button" className="link-btn part-token" onClick={() => onToken(name)}>
                {name}
              </button>
            ) : (
              <span className="part-token">{name}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function UsedIn({ detail, screenOf, onScreen }: Pick<PageProps, 'detail' | 'screenOf' | 'onScreen'>) {
  return (
    <section aria-label="Used in">
      <h4>{filesText(detail.uses.length)}</h4>
      <ul>
        {detail.usedIn.map(({ file, count, route }) => {
          const screen = screenOf(route);
          return (
            <li key={file} className="used-row">
              {screen ? (
                <button type="button" className="link-btn used-file" onClick={() => onScreen(screen)}>
                  {file}
                </button>
              ) : (
                <span className="used-file">{file}</span>
              )}
              {count > 0 && <span className="used-count">×{count}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function OnBoard({ onBoard }: Pick<PageProps, 'onBoard'>) {
  const { text, outlined, canOutline, onOutline, onGo, onEdit } = onBoard;
  return (
    <section aria-label="On the board">
      <h4>On the board</h4>
      <p className="components-count" role="status">
        {text}
      </p>
      <div className="components-actions">
        <button type="button" aria-pressed={outlined} disabled={!canOutline} onClick={onOutline}>
          Outline them
        </button>
        <button type="button" disabled={!onGo} onClick={onGo ?? undefined}>
          Go to one
        </button>
        <button type="button" disabled={!onEdit} onClick={onEdit ?? undefined}>
          Edit component
        </button>
      </div>
    </section>
  );
}

function About({ detail, canAsk, onDescribe }: Pick<PageProps, 'detail' | 'canAsk' | 'onDescribe'>) {
  if (detail.about) return <p className="components-about">{detail.about}</p>;
  if (!canAsk) return null;
  return (
    <button type="button" className="link-btn components-about" onClick={onDescribe}>
      Ask Claude to describe it
    </button>
  );
}

/** One component: what it is, what it takes and what the places that use it give it. */
export function ComponentPage(props: PageProps) {
  const { detail, onBack } = props;
  const back = useRef<HTMLButtonElement>(null);
  // What was pressed to get here is gone: the focus must not drop to the page, where ⌫ is the board's.
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <div className="component-page">
      <header className="component-head">
        <button ref={back} type="button" className="icon" aria-label="Back to the components" onClick={onBack}>
          ‹
        </button>
        <h3>{detail.name}</h3>
      </header>
      <CopyName name={copyName(detail)} signal={null} />
      <About {...props} />
      <OnBoard onBoard={props.onBoard} />
      {props.sheet}
      {props.options}
      {detail.partial && (
        <p className="components-note">Some uses may be missing or can’t be told, so counts may be low.</p>
      )}
      {sections(detail).map((section) => (
        <PartsSection key={section.title} section={section} tokens={props.tokens} onToken={props.onToken} />
      ))}
      {detail.unread && <p className="components-note">Not all of its props could be read. See the file.</p>}
      <UsedIn detail={detail} screenOf={props.screenOf} onScreen={props.onScreen} />
    </div>
  );
}
