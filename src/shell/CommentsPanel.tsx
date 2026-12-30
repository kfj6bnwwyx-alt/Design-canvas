import { useEffect, useRef, useState } from 'react';
import { pageOf, type Thread } from '../shared/comment.ts';
import { samePage } from '../shared/paths.ts';
import { type CommentsListSays, type CommentsLoad, commentsListSays } from './commentsList.ts';
import { isOnDoc } from './docThreads.ts';
import { usePageName } from './pageName.ts';
import { ThreadItem } from './ThreadItem.tsx';
import { ThreadView, type ThreadViewProps } from './ThreadView.tsx';

type Show = 'open' | 'resolved';

interface Props extends ThreadViewProps {
  threads: Thread[];
  /** Whether the first list has arrived; until it has, an empty list says nothing. */
  load: CommentsLoad;
  onReload: () => void;
  openId: string | null;
  /** The active screen's page, for "This page". */
  page: string;
  /** Your name, for "Mentions you". */
  me: string;
  /** The document whose threads alone are listed, asked for from it; `fresh` until the panel has the focus. */
  doc: { slug: string; title: string; fresh: boolean } | null;
  /** List every thread again. */
  onAllDocs: () => void;
  onDocShown: () => void;
}

/** The panel's Comments view: every thread, filtered, or one thread with its replies. */
export function CommentsPanel(props: Props) {
  const { threads, openId, page, load, doc } = props;
  const [show, setShow] = useState<Show>('open');
  const [onlyPage, setOnlyPage] = useState(false);
  const filter = useRef<HTMLInputElement>(null);
  const nameOf = usePageName();
  const { onDocShown } = props;
  const fresh = !!doc?.fresh;
  // Asked for from the open document: its open threads, and the keyboard goes to them.
  useEffect(() => {
    if (!fresh) return;
    setShow('open');
    filter.current?.focus();
    onDocShown();
  }, [fresh, onDocShown]);
  const open = openId ? threads.find((t) => t.id === openId) : undefined;
  if (open) return <ThreadView key={open.id} thread={open} {...props} />;

  const isListed = (t: Thread) => {
    if (doc) return isOnDoc(t, doc.slug);
    if (!onlyPage) return true;
    const p = pageOf(t.anchor);
    return p !== null && samePage(p, page);
  };
  const shown = threads.filter((t) => (show === 'resolved' ? t.resolved : !t.resolved) && isListed(t)).reverse();
  const says = commentsListSays(load, { all: threads.length, shown: shown.length }, show);

  return (
    <section className="comments" aria-label="Comments">
      <ShowScope show={show} onShow={setShow} />
      <label className="comments-filter">
        <input
          ref={filter}
          type="checkbox"
          checked={doc ? true : onlyPage}
          onChange={(e) => (doc ? props.onAllDocs() : setOnlyPage(e.target.checked))}
        />
        {doc ? `Only on the document ${doc.title}` : `Only this page (${nameOf(page)})`}
      </label>
      {says === 'threads' ? (
        <ThreadLists shown={shown} {...props} />
      ) : (
        <ListNote says={says} onReload={props.onReload} />
      )}
    </section>
  );
}

function ShowScope({ show, onShow }: { show: Show; onShow: (show: Show) => void }) {
  return (
    <div className="scope" role="radiogroup" aria-label="Show">
      {(['open', 'resolved'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={show === v}
          className={show === v ? 'on' : ''}
          onClick={() => onShow(v)}
        >
          {v === 'open' ? 'Open' : 'Resolved'}
        </button>
      ))}
    </div>
  );
}

/** The threads shown, with the ones that have lost their element set apart. */
function ThreadLists({ shown, ...props }: { shown: Thread[] } & Props) {
  const lost = shown.filter((t) => props.detached.has(t.id));
  const found = shown.filter((t) => !props.detached.has(t.id));
  const item = (t: Thread) => <ThreadItem key={t.id} thread={t} {...props} />;
  return (
    <>
      <ol className="thread-list">{found.map(item)}</ol>
      {lost.length > 0 && (
        <>
          <h3 className="thread-group">Can’t find their element</h3>
          <p className="hint thread-group-hint">
            The page changed beyond recognition, or the element is gone. Open one and pin it again.
          </p>
          <ol className="thread-list">{lost.map(item)}</ol>
        </>
      )}
    </>
  );
}

const NOTES: Record<Exclude<CommentsListSays, 'threads' | 'failed'>, string> = {
  loading: 'Loading comments…',
  empty: 'No comments yet. Press C, then click an element, a screen or the canvas.',
  'none-resolved': 'No resolved threads.',
  'none-open': 'No open threads here.',
};

function ListNote({ says, onReload }: { says: Exclude<CommentsListSays, 'threads'>; onReload: () => void }) {
  if (says !== 'failed') return <p className="hint comments-empty">{NOTES[says]}</p>;
  return (
    <div className="comments-empty">
      <p className="comment-error" role="alert">
        Couldn't load the comments. Trying again.
      </p>
      <button type="button" onClick={onReload}>
        Try again now
      </button>
    </div>
  );
}
