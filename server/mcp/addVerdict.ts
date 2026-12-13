import type { Refusable } from '../claudeOnCanvas.ts';

/** What came of asking for a screen: refused, already on the board (reloaded, not added), or added. */
export type AddVerdict = { kind: 'refused'; why: string } | { kind: 'skipped' } | { kind: 'added' };

export function addVerdict(said: Refusable): AddVerdict {
  if (typeof said === 'string') return { kind: 'refused', why: said };
  if (said?.existed) return { kind: 'skipped' };
  return { kind: 'added' };
}

export interface AddReport {
  added: { page: string; device: string }[];
  /** Already on the board, so reloaded instead. */
  skipped: { page: string; device: string; why: string }[];
  refused: { page: string; device: string; why: string }[];
}

const ALREADY_THERE = 'The board already had a screen of this page at this size, so it was reloaded, not added again.';

/** Put what came of one screen in the list it belongs to. */
export function record(report: AddReport, page: string, device: string, verdict: AddVerdict): void {
  if (verdict.kind === 'refused') report.refused.push({ page, device, why: verdict.why });
  else if (verdict.kind === 'skipped') report.skipped.push({ page, device, why: ALREADY_THERE });
  else report.added.push({ page, device });
}
