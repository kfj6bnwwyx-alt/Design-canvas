import { type MutableRefObject, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import type { ComponentList as List } from '../shared/components.ts';
import { ComponentPage, type PageProps } from './ComponentPage.tsx';
import { componentsList, filesText } from './componentsList.ts';
import { ExploreOptions } from './ExploreOptions.tsx';
import { SheetOnBoard } from './SheetSection.tsx';
import type { ComponentOptionsApi } from './useComponentOptions.ts';
import type { ComponentSheetApi } from './useComponentSheet.ts';
import type { ComponentsApi } from './useComponents.ts';
import './Components.css';

interface ListProps {
  list: List | null;
  failed: boolean;
  query: string;
  gone: string | null;
  scroll: MutableRefObject<number>;
  /** The row to give the focus back to. */
  last: string | null;
  onSearch: (query: string) => void;
  onShow: (id: string) => void;
  /** *Show on a sheet*, for one of each. */
  sheet?: ReactNode;
}

/** What is said in place of rows, or above them. */
function ListNotes({ list, failed, query, gone, found }: ListProps & { found: number }) {
  return (
    <>
      {gone && (
        <p className="components-note" role="status">
          {gone} is no longer in the project’s code.
        </p>
      )}
      {!list && <p className="components-note">{failed ? 'The components couldn’t be read.' : 'Reading the code…'}</p>}
      {list && !list.complete && (
        <p className="components-note">
          Not all of the project’s code could be read, so some may be missing and counts may be low.
        </p>
      )}
      {list && list.components.length === 0 && <p className="components-note">No components found.</p>}
      {list && list.components.length > 0 && found === 0 && (
        <p className="components-note">No components match “{query.trim()}”.</p>
      )}
    </>
  );
}

/** The project's components, the most used first. */
export function ComponentList(props: ListProps) {
  const { list, query, scroll, last, onSearch, onShow } = props;
  const found = componentsList(list?.components ?? [], query);
  const rows = useRef<HTMLDivElement>(null);
  // Back where it was, with the focus on the row that was opened.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as the list is drawn again
  useLayoutEffect(() => {
    if (rows.current) rows.current.scrollTop = scroll.current;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as the list is drawn again
  useEffect(() => {
    if (last === null) return;
    const row = [...(rows.current?.querySelectorAll<HTMLElement>('button[data-component]') ?? [])].find(
      (b) => b.dataset.component === last,
    );
    row?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <input
        type="search"
        className="components-search"
        placeholder="Search"
        aria-label="Search components"
        spellCheck={false}
        value={query}
        onChange={(e) => onSearch(e.target.value)}
      />
      <div className="components-list" ref={rows} onScroll={(e) => (scroll.current = e.currentTarget.scrollTop)}>
        {!!list?.components.length && props.sheet}
        <ListNotes {...props} found={found.length} />
        <ul>
          {found.map((c) => (
            <li key={c.id}>
              <button type="button" data-component={c.id} title={c.file} onClick={() => onShow(c.id)}>
                <span className="component-name">{c.name}</span>
                <span className="component-uses">{filesText(c.uses, list?.complete)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!!list?.more && <p className="components-note">and {list.more} more</p>}
      </div>
    </>
  );
}

interface Props {
  components: ComponentsApi & { sheet: ComponentSheetApi; options: ComponentOptionsApi };
  /** The screen that shows a component's sheet, by its page, or the sheet of them all with null. */
  sheetScreen: (path: string | null) => string | null;
  page: Omit<PageProps, 'detail' | 'onBack' | 'onDescribe' | 'sheet' | 'options'> & {
    onDescribe: (detail: PageProps['detail']) => void;
  };
}

/** The list, or the page of the component that was opened from it. */
export function ComponentsView({ components, sheetScreen, page }: Props) {
  const { open, openId, list, sheet } = components;
  const total = list ? list.components.length + list.more : 0;
  if (openId === null) {
    return (
      <div className="components">
        <ComponentList
          {...components}
          onSearch={components.search}
          onShow={components.show}
          sheet={<SheetOnBoard sheet={sheet} target={null} total={total} frameId={sheetScreen(null)} />}
        />
      </div>
    );
  }
  return (
    <div className="components">
      {open ? (
        <ComponentPage
          key={open.id}
          {...page}
          detail={open}
          sheet={<SheetOnBoard sheet={sheet} target={open} frameId={sheet.plan && sheetScreen(sheet.plan.path)} />}
          options={<ExploreOptions options={components.options} target={open} />}
          onBack={components.back}
          onDescribe={() => page.onDescribe(open)}
        />
      ) : (
        <p className="components-note">{components.failed ? 'It couldn’t be read.' : 'Reading the code…'}</p>
      )}
    </div>
  );
}
