// What the summary says about `--unsent-edits`: which screens show the edits, and which couldn't.

import type { UnsentReport } from './unsent.ts';

export interface UnsentLine {
  report: UnsentReport;
  /** How many edits were not yet sent. */
  edits: number;
  /** Each screen's name and page, by id. */
  labels: Record<string, string>;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
  return `${shown}${missed} A variant’s own edits are never published.`;
}
