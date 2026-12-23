// `canvas publish --unsent-edits`: reading the edits not yet sent, and dressing the screens that can wear them.

import type { Board } from '../../src/shell/board.ts';
import type { TrackedEdit } from '../../src/shell/edits.ts';
import { parseSavedEdits } from '../../src/shell/savedEdits.ts';
import { parseEdits } from '../edits.ts';
import { canvasFile, readOwnFile } from '../ownFile.ts';
import { withStyle } from './draftStyle.ts';
import type { Plan } from './sources.ts';
import { editsFor, type UnsentStyle, unsentStyle } from './unsentCss.ts';

export interface UnsentRead {
  /** The edits in `.canvas/tracked-edits.json` that aren't in `.canvas/edits.json`, so weren't sent. */
  edits: TrackedEdit[];
  notices: string[];
}

/** A file's JSON: null when there's no file, undefined when it can't be read. */
async function readJson(root: string, name: string): Promise<unknown> {
  try {
    const text = await readOwnFile(root, canvasFile(root, name));
    return text === null ? null : JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The edits made on the canvas and not sent to Claude. A file that can't be read is said so, and gives none. */
export async function readUnsent(root: string): Promise<UnsentRead> {
  const tracked = await readJson(root, 'tracked-edits.json');
  const sent = await readJson(root, 'edits.json');
  if (tracked === undefined || sent === undefined)
    return {
      edits: [],
      notices: ['.canvas/tracked-edits.json or .canvas/edits.json couldn’t be read, so no unsent edits are published.'],
    };
  const sentIds = new Set(parseEdits(sent).map((e) => e.id));
  return { edits: parseSavedEdits(tracked).filter((t) => !sentIds.has(t.edit.id)), notices: [] };
}

/** What `--unsent-edits` did, to say before publishing. */
export interface UnsentReport {
  /** Screens that show edits, with how many changes each. */
  applied: { screen: string; changes: number }[];
  /** Screens that have edits but can't wear them: a live page framed from the site, or one not shown. */
  notApplied: string[];
  /** Drafts with edits inside web components, which are only put on pictures. */
  insideDrafts: string[];
  /** How many token edits are put on a picture or draft. */
  tokens: number;
}

const wears = (plan: Plan): plan is Extract<Plan, { kind: 'draft' | 'capture' }> =>
  plan.kind === 'draft' || plan.kind === 'capture';

/** One screen's plan dressed in its style, and what that comes to for the report. */
function dress(plan: Plan, style: UnsentStyle, id: string, report: UnsentReport): Plan {
  if (!wears(plan)) {
    report.notApplied.push(id);
    return plan;
  }
  report.tokens = Math.max(report.tokens, style.tokens);
  if (plan.kind === 'draft') {
    if (style.shadowChanges) report.insideDrafts.push(id);
    if (!style.changes) return plan;
    report.applied.push({ screen: id, changes: style.changes });
    return { ...plan, html: withStyle(plan.html, style.css) };
  }
  const changes = style.changes + style.shadowChanges;
  if (!changes) return plan;
  report.applied.push({ screen: id, changes });
  return { ...plan, css: style.elementCss, shadow: style.shadow, tokens: style.tokenValues };
}

/** The plans with each draft and picture given its screen's unsent edits, and a report on which screens got them. */
export function withUnsentEdits(
  board: Board,
  plans: Map<string, Plan>,
  edits: TrackedEdit[],
): { plans: Map<string, Plan>; report: UnsentReport } {
  const out = new Map(plans);
  const report: UnsentReport = { applied: [], notApplied: [], insideDrafts: [], tokens: 0 };
  for (const frame of board.frames) {
    const plan = plans.get(frame.id);
    if (!plan || !editsFor(edits, frame).length) continue;
    out.set(frame.id, dress(plan, unsentStyle(edits, frame), frame.id, report));
  }
  return { plans: out, report };
}
