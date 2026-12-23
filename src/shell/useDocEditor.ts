import { useCallback, useEffect, useRef, useState } from 'react';
import { type DocInfo, shouldRenameDoc } from '../shared/docs.ts';
import {
  type DocDraft,
  draftText,
  isDirty,
  keepMine,
  loadTheirs,
  markSent,
  received,
  saved,
  shouldSave,
  startDraft,
  startFromHeld,
  stuck,
  typed,
  UNTITLED,
  unsent,
} from './docDraft.ts';
import { type DocWrite, fitsKeepalive } from './docFiles.ts';
import type { RenameDoc } from './docRenaming.ts';
import { heldDoc, holdDoc, releaseDoc } from './heldDocs.ts';
import type { DocsApi } from './useDocs.ts';

/** How long typing rests before it's written. */
const SAVE_AFTER = 600;

/**
 * `gone`: the file isn't there any more, renamed or removed elsewhere; the typing stays, to be saved as a new one.
 * `stuck`: the editor's last change couldn't be written as Markdown, so it isn't saved (`DocDraft.stuck`).
 */
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed' | 'gone' | 'stuck';

export interface DocEditorApi {
  draft: DocDraft | null;
  state: SaveState;
  setTitle: (title: string) => void;
  setBody: (body: string) => void;
  /** Whether the editor's last change could be written as Markdown. */
  setStuck: (stuck: boolean) => void;
  /** The editor's last change waits to be written as Markdown (`laterCheck.ts`): how to have that done now, or null. */
  setWaiting: (flush: (() => void) | null) => void;
  /** Have a change that waits written now, and how the document then stands. */
  settle: () => SaveState;
  /** Write what's typed now, not after the pause. */
  flush: () => void;
  /** Name the file after the title if its name was made from the last one, writing what's typed in the same step. */
  nameFile: () => void;
  loadTheirs: () => void;
  keepMine: () => void;
  /** The file has gone elsewhere: make a new document of what's typed, and point the card at it. */
  saveAsNew: () => void;
}

const stateOf = (d: DocDraft | null, failed: boolean, gone: boolean, waiting: boolean): SaveState => {
  if (!d) return 'saved';
  if (gone) return 'gone';
  if (d.stuck) return 'stuck';
  if (waiting) return 'unsaved';
  if (d.sent.length) return 'saving';
  if (failed) return 'failed';
  return isDirty(d) ? 'unsaved' : 'saved';
};

/** The file's name while it's open, and the title that name was made from, which renaming moves on together. */
interface FileName {
  slug: string;
  /** The title as the file was opened or last renamed: a name made from it may follow a new one. */
  from: string;
  /** A rename under way: writes wait for it, so none lands under the old name after the file has moved. */
  renaming: Promise<void> | null;
  /** The server said there's no file of this name: nothing more is written to it. */
  gone: boolean;
}

/** The draft to open with: typing held from when the page last went, if there is any for this file, else the file. */
function firstDraft(slug: string, info: DocInfo | undefined): DocDraft | null {
  if (!info) return null;
  const held = heldDoc(slug);
  return held && held.text !== info.text ? startFromHeld(held, info.text) : startDraft(info.text);
}

/** What the person should see after a write answered. */
function afterWrite(d: DocDraft, text: string, stored: DocWrite): DocDraft {
  return stored && stored !== 'gone' ? saved(d, text) : unsent(d, text);
}

/**
 * One document open for writing: typing is saved after a pause, and straight away on blur, on closing and as the page
 * goes. The file changing underneath is shown at once with nothing unsaved, or held for the person to choose. With
 * `rename`, `nameFile` names the file after a new title; the editor stays open and keeps writing under the new name.
 * A card pointed at a new name (a rename made elsewhere) is followed, typing and all. Typing too large to send as the
 * page goes is held in browser storage and offered when the document is next opened.
 */
export function useDocEditor(
  slug: string,
  info: DocInfo | undefined,
  save: DocsApi['save'],
  rename?: RenameDoc,
): DocEditorApi {
  const [draft, setDraft] = useState<DocDraft | null>(() => firstDraft(slug, info));
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false);
  // The draft as of the last change, for writes started outside a render (timers, unload, unmount).
  const latest = useRef(draft);
  const file = useRef<FileName>({
    slug,
    from: draft?.title ?? '',
    renaming: null,
    gone: false,
  });
  const update = useCallback((next: (d: DocDraft) => DocDraft) => {
    if (!latest.current) return;
    latest.current = next(latest.current);
    setDraft(latest.current);
  }, []);
  // The editor's change that isn't in the draft yet: it's put there before the draft is read for anything that counts.
  const [waiting, setWaiting] = useState(false);
  const flushWaiting = useRef<(() => void) | null>(null);
  const takeWaiting = useCallback(() => flushWaiting.current?.(), []);
  const markGone = useCallback((now: boolean) => {
    file.current.gone = now;
    setGone(now);
  }, []);

  const heard = useCallback(
    (name: string, text: string, stored: DocWrite) => {
      if (stored === 'gone') markGone(true);
      else setFailed(!stored);
      if (stored && stored !== 'gone') releaseDoc(name);
      update((x) => afterWrite(x, text, stored));
    },
    [markGone, update],
  );

  const send = useCallback(
    (leaving: boolean) => {
      const { renaming } = file.current;
      if (renaming) {
        renaming.then(() => send(leaving));
        // The editor may be gone by then: its last change is taken while it's here.
        takeWaiting();
        return;
      }
      takeWaiting();
      const d = latest.current;
      if (!d || file.current.gone || !shouldSave(d)) return;
      const text = draftText(d);
      const name = file.current.slug;
      // A body the browser won't keep alive is held for the next load, and sent anyway in case the page stays.
      const keepalive = leaving && fitsKeepalive(text);
      if (leaving && !keepalive) holdDoc(name, { text, base: d.base });
      update((x) => markSent(x, text));
      save(name, text, keepalive)
        .catch(() => null)
        .then((stored) => {
          // No file of that name because this editor has just renamed it (or is renaming it, with this typing or
          // newer): the file isn't gone, and what's typed is written again under the new name if it needs to be.
          if (stored === 'gone' && (file.current.renaming || file.current.slug !== name))
            return update((x) => unsent(x, text));
          heard(name, text, stored);
        });
    },
    [save, update, heard, takeWaiting],
  );

  const nameFile = useCallback(() => {
    takeWaiting();
    const at = file.current;
    const d = latest.current;
    const title = d?.title.trim() ?? '';
    if (!rename || !d || at.renaming || at.gone || !shouldRenameDoc(at.slug, at.from, title)) return send(false);
    // What's typed goes with the rename, in one request the server does in one step: a tab closed at this moment
    // keeps both, and nothing waits for an earlier write to be answered first (one that lands after the file has
    // moved is told so, and ignored above).
    const text = shouldSave(d) ? draftText(d) : undefined;
    const failed = () => {
      if (text !== undefined) update((x) => unsent(x, text));
    };
    if (text !== undefined) update((x) => markSent(x, text));
    at.renaming = rename(at.slug, title, undefined, text)
      .then((name) => {
        if (!name) return failed();
        releaseDoc(at.slug);
        Object.assign(at, { slug: name, from: title });
        if (text !== undefined) update((x) => saved(x, text));
      })
      .catch(failed)
      .finally(() => {
        at.renaming = null;
      });
  }, [rename, send, update, takeWaiting]);

  const saveAsNew = useCallback(() => {
    takeWaiting();
    const at = file.current;
    const d = latest.current;
    if (!rename || !d || !at.gone || at.renaming) return;
    const text = draftText(d);
    const title = d.title.trim() || UNTITLED;
    at.renaming = rename(at.slug, title, text)
      .then((name) => {
        if (!name) return;
        releaseDoc(at.slug);
        Object.assign(at, { slug: name, from: title });
        markGone(false);
        setFailed(false);
        update((x) => saved(x, text));
      })
      .catch(() => {})
      .finally(() => {
        at.renaming = null;
      });
  }, [rename, markGone, update, takeWaiting]);

  // The card points at another name, not by this editor's renaming: the file was renamed elsewhere (`useDocs`). The
  // typing goes with it and is written there; the text is followed below.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (slug === file.current.slug || file.current.renaming) return;
    file.current.slug = slug;
    file.current.from = info?.title ?? latest.current?.title ?? '';
    markGone(false);
    send(false);
  }, [slug]);

  const text = info?.text;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the text matters here, not the rest of `info`
  useEffect(() => {
    if (text === undefined) return;
    // Typing still waiting is unsaved typing: the new text mustn't replace it as if there were none.
    takeWaiting();
    if (!latest.current) {
      latest.current = firstDraft(file.current.slug, info) ?? startDraft(text);
      file.current.from = latest.current.title;
      setDraft(latest.current);
    } else update((d) => received(d, text));
  }, [text, update, takeWaiting]);

  useEffect(() => {
    // A change that waits is put in the draft when typing pauses, and this then waits from there.
    if (waiting || !draft || !shouldSave(draft)) return;
    const timer = setTimeout(() => send(false), SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [draft, send, waiting]);

  useEffect(() => {
    const onLeave = () => send(true);
    window.addEventListener('pagehide', onLeave);
    return () => {
      window.removeEventListener('pagehide', onLeave);
      // Closing writes what's typed. The page stays, so it's an ordinary write, of any size: a card taken off while
      // its document is open still gets the last of its typing.
      send(false);
    };
  }, [send]);

  return {
    draft,
    state: stateOf(draft, failed, gone, waiting),
    setTitle: (title) => update((d) => typed(d, { title })),
    setBody: (body) => update((d) => typed(d, { body })),
    setStuck: (now) => update((d) => stuck(d, now)),
    setWaiting: (flush) => {
      flushWaiting.current = flush;
      setWaiting(flush !== null);
    },
    settle: () => {
      takeWaiting();
      return stateOf(latest.current, failed, file.current.gone, false);
    },
    flush: () => send(false),
    nameFile,
    loadTheirs: () => {
      takeWaiting();
      releaseDoc(file.current.slug);
      update(loadTheirs);
    },
    keepMine: () => {
      takeWaiting();
      update(keepMine);
    },
    saveAsNew,
  };
}
