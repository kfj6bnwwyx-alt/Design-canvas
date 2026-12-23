// What the summary says about `--unsent-edits`: which screens show the edits, and which couldn't.

import { plural } from '../../src/shared/text.ts';
import type { UnsentReport } from './unsent.ts';

export interface UnsentLine {
  report: UnsentReport;
  /** How many edits were not yet sent. */
  edits: number;
  /** Each screen's name and page, by id. */
  labels: Record<string, string>;
}

/** A sentence or two, for the paragraph on what's public. */
export function describeUnsent({ report, edits, labels }: UnsentLine): string {
  const shown = report.applied.length
    ? `Edits not yet sent to Claude (${plural(edits, 'edit')}) are published too, on ${report.applied
        .map((a) => `${labels[a.screen] ?? a.screen} (${plural(a.changes, 'change')})`)
        .join(', ')}.`
    : edits
      ? 'Edits not yet sent to Claude were looked for, and none belongs to a picture or a draft on this board, so none is published.'
      : 'There are no edits not yet sent to Claude, so none is published.';
  const missed = report.notApplied.length
    ? ` Not shown, since a live page can’t wear them: ${report.notApplied.map((id) => labels[id] ?? id).join(', ')}.`
    : '';
  const inside = report.insideDrafts.length
    ? ` Edits inside web components are put on pictures only, not on the drafts: ${report.insideDrafts
        .map((id) => labels[id] ?? id)
        .join(', ')}.`
    : '';
  const tokens = report.tokens
    ? ` ${plural(report.tokens, 'token change')} ${report.tokens === 1 ? 'is' : 'are'} among them, on every picture and draft but a variant’s.`
    : '';
  return `${shown}${tokens}${missed}${inside} A variant’s own edits are never published.`;
}
