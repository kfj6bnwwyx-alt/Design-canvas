import { draftPage } from '../shared/drafts.ts';
import { acting } from './pageKey.ts';

const api = (slug: string) => `/__canvas/api/drafts/${slug}`;

export const readDraft = async (slug: string): Promise<string | null> => {
  const res = await acting(api(slug));
  return res.ok ? ((await res.json()) as { html: string }).html : null;
};

export const writeDraft = async (slug: string, html: string): Promise<boolean> => {
  const res = await fetch(api(slug), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ html }),
  });
  return res.ok;
};

export interface DraftRestore {
  /** The text a snapshot wants, and the one it's coming from, by draft. */
  to: Record<string, string>;
  from: Record<string, string>;
  /** Each draft's file before its first change here, for one a snapshot has no text for. */
  originals: ReadonlyMap<string, string>;
  read: (slug: string) => Promise<string | null>;
  write: (slug: string, html: string) => Promise<boolean>;
  /** Show a draft's file again in the screens on it. */
  reload: (page: string) => void;
}

/** Put one draft back. False if its text couldn't be. One changed since by something else keeps that change. */
async function restoreDraft(slug: string, wanted: string, was: string | undefined, o: DraftRestore): Promise<boolean> {
  try {
    const now = await o.read(slug);
    if (now === null) return false;
    if (now !== was) return true;
    const written = await o.write(slug, wanted);
    if (written) o.reload(draftPage(slug));
    return written;
  } catch {
    return false;
  }
}

/**
 * Put draft files back as they were in a snapshot. One changed since by something else, like Claude, keeps that change.
 * Every draft gets its try; rejects afterwards, naming those whose text couldn't be put back.
 */
export async function restoreDrafts(o: DraftRestore): Promise<void> {
  const { to, from, originals } = o;
  const failed: string[] = [];
  for (const slug of new Set([...Object.keys(to), ...Object.keys(from)])) {
    const original = originals.get(slug);
    const wanted = to[slug] ?? original;
    const was = from[slug] ?? original;
    if (wanted === undefined || wanted === was) continue;
    if (!(await restoreDraft(slug, wanted, was, o))) failed.push(slug);
  }
  if (failed.length) throw new Error(`Couldn’t undo the text in ${failed.join(', ')}: its file couldn’t be changed.`);
}
