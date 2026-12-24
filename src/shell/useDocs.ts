import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type DocInfo, parseDocStamps, parseOmitted } from '../shared/docs.ts';
import {
  copyDoc,
  createDoc,
  type DocWrite,
  listedDocs,
  movedDoc,
  readDoc,
  staleDocs,
  withDocInfo,
  withListedDocs,
  writeDoc,
} from './docFiles.ts';
import type { DocMove } from './docRenaming.ts';
import { restoreHeldDocs, setHeldDocsProject } from './heldDocs.ts';
import { retryLoad } from './retryLoad.ts';
import { useServerEvent } from './serverEvents.ts';
import { useEventHold } from './useEventHold.ts';
import { useLatest } from './useLatest.ts';

export interface DocsApi {
  /** Every document in the project, by its file's name. */
  bySlug: Record<string, DocInfo>;
  /** How many documents past the limit the server left out of the list, so they're in no list here. */
  omitted: number;
  /** The list has come from the server: a card whose file isn't in it has lost its file. */
  loaded: boolean;
  /** A new file, or null if the server wouldn't make one. */
  create: (title?: string) => Promise<DocInfo | null>;
  /** A copy of a document in a file of its own, or null if the server wouldn't make one. */
  copy: (slug: string, hidden: boolean) => Promise<DocInfo | null>;
  /**
   * Replace a document's whole file; null if it was refused, `gone` if there's no file of that name any more (renamed
   * or removed elsewhere: nothing is made). `keepalive` for a write as the page goes.
   */
  save: (slug: string, text: string, keepalive?: boolean) => Promise<DocWrite>;
  /** A document's file has a new name: the old one is gone from the list. */
  renamed: (from: string, doc: DocInfo) => void;
  /** The last rename the event stream showed that this tab didn't make: the cards follow it (`useDocRenaming`). */
  moved: DocMove | null;
  /** Hold the event stream's word on the documents until `work`, a rename of this tab's own, has been followed. */
  during: <T>(work: Promise<T>) => Promise<T>;
}

/**
 * The project's documents (`.canvas/docs/`) as the server holds them, kept in step through the event stream. That
 * says only which documents there are and when each changed, so this fetches the ones it hasn't got a current copy of.
 */
export function useDocs(projectKey: string | null = null): DocsApi {
  const [list, setList] = useState<DocInfo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [omitted, setOmitted] = useState(0);
  const current = useLatest(list);
  // What the last event listed: a fetch that comes back after its document has gone isn't put back.
  const listed = useRef<Set<string> | null>(null);

  const [moved, setMoved] = useState<DocMove | null>(null);

  const take = useCallback(<T extends DocWrite>(doc: T) => {
    if (doc && doc !== 'gone') setList((now) => withDocInfo(now, doc));
    return doc;
  }, []);

  // Tried again until the server answers: until then no card can say its document is missing or show its title.
  useEffect(
    () =>
      retryLoad(
        async () => {
          const listing = await listedDocs();
          if (!listing) return false;
          setList(listing.docs);
          setOmitted(listing.omitted);
          setLoaded(true);
          return true;
        },
        () => {},
      ),
    [],
  );

  // Typing held in browser storage as the page last went, too large to send then: only this project's, once both the
  // project and its documents are known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when both are known
  useEffect(() => {
    setHeldDocsProject(projectKey);
    if (!projectKey || !loaded) return;
    restoreHeldDocs(current.current, (slug, text) => writeDoc(slug, text).then(take)).catch(() => {});
  }, [projectKey, loaded]);

  const renamed = useCallback(
    (from: string, doc: DocInfo) => {
      // The list too, now: what the stream says next is read against it before the next render.
      current.current = withDocInfo(
        current.current.filter((d) => d.slug !== from),
        doc,
      );
      setList(current.current);
    },
    [current],
  );

  /** A rename made elsewhere, if the event shows one cleanly and the new file says what the old one did. */
  const followMove = useCallback(
    (move: { from: DocInfo; to: string }) =>
      readDoc(move.to)
        .then((doc) => {
          if (!doc || !listed.current?.has(doc.slug)) return;
          // Not the same text: a document removed and another added, not a rename. The new one is simply taken.
          if (doc.text !== move.from.text) return void take(doc);
          renamed(move.from.slug, doc);
          setMoved({ from: move.from.slug, to: doc.slug });
        })
        .catch(() => {}),
    [renamed, take],
  );

  const applyDocs = (data: unknown) => {
    const stamps = parseDocStamps(data);
    setOmitted(parseOmitted(data));
    listed.current = new Set(stamps.map((s) => s.slug));
    const move = movedDoc(current.current, stamps);
    setList((now) => withListedDocs(now, stamps));
    if (move) followMove(move);
    for (const slug of staleDocs(current.current, stamps)) {
      if (slug === move?.to) continue;
      readDoc(slug)
        .then((doc) => doc && listed.current?.has(doc.slug) && take(doc))
        .catch(() => {});
    }
  };
  // A rename of this tab's own holds the stream's word until the cards have followed it (`eventHold.ts`).
  const hold = useEventHold<unknown>(applyDocs);
  useServerEvent('docs', (data) => hold.event(data));

  const create = useCallback((title?: string) => createDoc(title).then(take), [take]);
  const copy = useCallback((slug: string, hidden: boolean) => copyDoc(slug, hidden).then(take), [take]);
  const save = useCallback(
    (slug: string, text: string, keepalive?: boolean) => writeDoc(slug, text, keepalive).then(take),
    [take],
  );

  const bySlug = useMemo(() => Object.fromEntries(list.map((d) => [d.slug, d])), [list]);
  return { bySlug, loaded, omitted, create, copy, save, renamed, moved, during: hold.during };
}
