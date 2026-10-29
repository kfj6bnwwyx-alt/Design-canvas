// Checking that an applied edit really landed (SPEC.md section 6): which
// screens can show it, and whether the measured styles match.

import type { StyleProp } from '../shared/protocol.ts';
import { type FrameModel, samePage } from './board.ts';
import { changeKey, type TrackedEdit } from './edits.ts';
import { deviceByName } from './viewport.ts';

/** The props one screen must show, and the values they should have. */
export interface Check {
  frameId: string;
  expected: Partial<Record<StyleProp, string>>;
}

/**
 * Which screens to measure an edit in, and what each should show: every
 * screen on the edit's page, with all-widths changes checked everywhere and a
 * breakpoint change only where the screen's device is in that range. Null
 * when some change has no screen to be checked in yet (the page isn't open, or
 * not at that device size).
 */
export function plan(t: TrackedEdit, frames: FrameModel[], connected: Record<string, boolean>): Check[] | null {
  // Only the screens that show this edit: its variant, or the ordinary screens for a shared edit.
  const inGroup = (f: FrameModel) => (t.group ? f.id === t.group : !f.variant);
  const onPage = frames.filter((f) => connected[f.id] && inGroup(f) && samePage(f.path, t.edit.element.page));
  const checks = new Map<string, Check>();
  for (const c of t.edit.changes) {
    const value = t.values[changeKey(c.prop, c.media)]?.to;
    if (value === undefined) continue;
    const where = onPage.filter((f) => !c.media || deviceByName(f.device).media === c.media);
    if (!where.length) return null;
    for (const f of where) {
      const check = checks.get(f.id) ?? { frameId: f.id, expected: {} };
      // An all-widths change is overridden by a breakpoint change on the same screen.
      if (!c.media && check.expected[c.prop as StyleProp] !== undefined) continue;
      check.expected[c.prop as StyleProp] = value;
      checks.set(f.id, check);
    }
  }
  return [...checks.values()];
}

/** Whether two computed values agree: px lengths within half a pixel, anything else exactly. */
export function sameValue(want: string, got: string): boolean {
  const a = /^(-?[\d.]+)px$/.exec(want.trim());
  const b = /^(-?[\d.]+)px$/.exec(got.trim());
  if (a && b) return Math.abs(Number(a[1]) - Number(b[1])) <= 0.5;
  return want.trim() === got.trim();
}

/** The differences between what a screen should show and what it does, e.g. `padding-top: wanted 16px, got 12px`. */
export function differences(
  expected: Partial<Record<StyleProp, string>>,
  got: Partial<Record<string, string>>,
): string[] {
  return Object.entries(expected).flatMap(([prop, want]) => {
    const value = got[prop] ?? '';
    return want === undefined || sameValue(want, value) ? [] : [`${prop}: wanted ${want}, got ${value || 'nothing'}`];
  });
}
