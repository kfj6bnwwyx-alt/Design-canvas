// For the editor's fuzzers: a written document read back with a definition for each reference the editor shows. One
// deleted in the session leaves what used it as text in the file, and that isn't a fault in what was written.

import { Fragment, type Node as PmNode } from '@tiptap/pm/model';
import { standIns } from './pieces.ts';
import { type ReadDoc, readDoc } from './sourceDoc.ts';

/** The Markdown read, its references to what the nodes shown use defined; null if it can't be read. */
export function readDefined(md: string, shown: PmNode[]): ReadDoc | null {
  const schema = shown[0]?.type.schema;
  if (!schema) return null;
  const defs = standIns(...shown);
  const back = readDoc(`${defs}${md}`, schema);
  if (!back || !defs) return back;
  const added = readDoc(defs, schema)?.sources.length ?? 0;
  const own = back.doc.content.content.slice(added);
  return { ...back, doc: back.doc.copy(Fragment.from(own)), sources: back.sources.slice(added) };
}
