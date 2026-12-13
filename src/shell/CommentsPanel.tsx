import { useState } from 'react';
import { pageOf, type Thread } from '../shared/comment.ts';
import { samePage } from '../shared/paths.ts';
import { ThreadItem } from './ThreadItem.tsx';
import { ThreadView, type ThreadViewProps } from './ThreadView.tsx';

type Show = 'open' | 'resolved';

interface Props extends ThreadViewProps {
  threads: Thread[];
  openId: string | null;
  /** The active screen's page, for "This page". */
  page: string;
  /** Your name, for "Mentions you". */
  me: string;
}

/** The panel's Comments view: every thread, filtered, or one thread with its replies. */
export function CommentsPanel(props: Props) {
  const { threads, openId, page } = props;
  const [show, setShow] = useState<Show>('open');
  const [onlyPage, setOnlyPage] = useState(false);
  const open = openId ? threads.find((t) => t.id === openId) : undefined;
  if (open) return <ThreadView key={open.id} thread={open} {...props} />;

  const onPage = (t: Thread) => {
    const p = pageOf(t.anchor);
    return p !== null && samePage(p, page);
  };
  const shown = threads
    .filter((t) => (show === 'resolved' ? t.resolved : !t.resolved) && (!onlyPage || onPage(t)))
    .reverse();

  return (
    <section className="comments" aria-label="Comments">
      <ShowScope show={show} onShow={setShow} />
      <label className="comments-filter">
        <input type="checkbox" checked={onlyPage} onChange={(e) => setOnlyPage(e.target.checked)} />
        Only this page ({page})
      </label>
      {shown.length ? (
        <ThreadLists shown={shown} {...props} />
      ) : (
        <EmptyHint anyThreads={!!threads.length} show={show} />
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

function EmptyHint({ anyThreads, show }: { anyThreads: boolean; show: Show }) {
  return (
    <p className="hint comments-empty">
      {!anyThreads
        ? 'No comments yet. Press C, then click an element, a screen or the canvas.'
        : show === 'resolved'
          ? 'No resolved threads.'
          : 'No open threads here.'}
    </p>
  );
}
