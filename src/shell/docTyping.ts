// What's typed in a document and not yet in its file, kept outside the dialog it's typed in, as what's typed to Claude
// is (claudeDraft.ts): a dialog that fails is drawn afresh (PartBoundary.tsx), and one closed before its text could be
// saved is opened again. In memory, for this tab only, by the document's file name: never on the board or in undo.

import { type DocDraft, isDirty } from './docDraft.ts';

/** The file's name, and the title that name was made from, which renaming moves on together. */
interface FileName {
  slug: string;
  /** The title as the file was opened or last renamed: a name made from it may follow a new one. */
  from: string;
  /** A rename under way: writes wait for it, so none lands under the old name after the file has moved. */
  renaming: Promise<void> | null;
  /** The server said there's no file of this name: nothing more is written to it. */
  gone: boolean;
}

/** One document being written. A write answered after the dialog has gone is heard here, by whichever shows it now. */
export interface DocTyping {
  draft: DocDraft | null;
  file: FileName;
  /** The last write was refused. */
  failed: boolean;
  /** Draws the open dialog again; null while none shows this. */
  show: (() => void) | null;
}

/** Those with something not known to be in the file. */
const kept = new Map<string, DocTyping>();

const isUnsaved = ({ draft }: DocTyping): boolean => !!draft && (isDirty(draft) || draft.sent.length > 0);

/** What was typed in this document and isn't saved, if anything. */
export const keptTyping = (slug: string): DocTyping | undefined => kept.get(slug);

const drop = (t: DocTyping) => {
  if (kept.get(t.file.slug) === t) kept.delete(t.file.slug);
};

/** After each change to `t`: kept while it has something unsaved, and not once it's saved or discarded. */
export function keepTyping(t: DocTyping): void {
  if (isUnsaved(t)) kept.set(t.file.slug, t);
  else drop(t);
}

/** Its file has another name now, made from the title `from`. */
export function nameTyping(t: DocTyping, slug: string, from: string): void {
  drop(t);
  Object.assign(t.file, { slug, from });
  keepTyping(t);
}

/**
 * A file was renamed elsewhere: typing no dialog shows goes with it. An open one is moved by its own editor, which
 * follows its card (`useDocEditor`), as is one whose own rename this is.
 */
export function moveTyping(from: string, to: string): void {
  const t = kept.get(from);
  if (!t || t.show || t.file.renaming || kept.has(to)) return;
  Object.assign(t, { failed: false });
  t.file.gone = false;
  nameTyping(t, to, t.draft?.parts.title ?? '');
}

/** Let go of typing whose document isn't `there` any more. Never of what a dialog shows. */
export function letGoOfTyping(there: (slug: string) => boolean): void {
  for (const [slug, t] of [...kept]) {
    if (t.show || there(slug)) continue;
    kept.delete(slug);
    // A write still to be answered has nothing to put back.
    t.draft = null;
  }
}

/** For tests: as a page just loaded has it. */
export const forgetTyping = (): void => kept.clear();
