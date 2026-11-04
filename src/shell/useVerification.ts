import { useEffect, useRef } from 'react';
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { sendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { useLatest } from './useLatest.ts';
import { useRequests } from './useRequests.ts';
import { type Check, differences, plan } from './verify.ts';

/** How long to keep re-measuring while the app reloads (HMR, or a full reload). */
const VERIFY_FOR = 10_000;
const RETRY_EVERY = 500;
/** A measure request the page never answers (it was reloading) counts as not found. */
const MEASURE_TIMEOUT = 1500;

type Measured = Extract<InspectorMessage, { type: 'measured' }>;

interface Options {
  edits: TrackedEdit[];
  sent: Record<string, Edit>;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  setStatus: (id: string, status: EditStatus, reason?: string) => Promise<unknown>;
  /** Drop an element's previews everywhere, so the measurement sees the source's styles. */
  clearPreview: (t: TrackedEdit) => void;
  /** Put an element's previews back (verification failed: show what was asked for again). */
  restorePreview: (t: TrackedEdit) => void;
}

type Measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => Promise<Measured | null>;

/** What's wrong in the screens right now, measured one after the other. */
async function problemsNow(t: TrackedEdit, checks: Check[], measure: Measure): Promise<string[]> {
  const problems: string[] = [];
  for (const check of checks) {
    const m = await measure(check.frameId, t, check.expected);
    if (!m?.found) problems.push(`element not found on ${t.edit.element.page}`);
    else problems.push(...differences(check.expected, m.styles, m.wanted));
  }
  return problems;
}

/**
 * Measure until the styles match or time runs out, and return what's still wrong. Null if the edit moved on meanwhile:
 * resent, withdrawn, discarded, or changed locally (then what's on screen is no longer what Claude applied).
 */
async function problemsOnceSettled(
  t: TrackedEdit,
  checks: Check[],
  measure: Measure,
  latest: { current: Options },
): Promise<string[] | null> {
  const id = t.edit.id;
  const until = Date.now() + VERIFY_FOR;
  for (;;) {
    const problems = await problemsNow(t, checks, measure);
    const now = latest.current.edits.find((e) => e.edit.id === id);
    if (!now || sendState(now, latest.current.sent[id]) !== 'applied') {
      // Checking took its preview away, and it's still an edit that isn't in the source.
      if (now) latest.current.restorePreview(now);
      return null;
    }
    if (!problems.length || Date.now() > until) return problems;
    await new Promise((r) => setTimeout(r, RETRY_EVERY));
  }
}

/**
 * Verify edits Claude marked applied: clear their previews, re-measure the
 * element in every screen that can show the change until the styles match or
 * time runs out, then report `verified` or `failed` with the difference. An
 * edit whose page isn't on any screen waits until one shows it. Returns the
 * handler for the inspectors' `measured` replies.
 */
export function useVerification(opts: Options): (msg: Measured) => void {
  const latest = useLatest(opts);
  const running = useRef(new Set<string>());
  const requests = useRequests<Measured>('m', MEASURE_TIMEOUT);

  const measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => {
    const { selector, text, html } = t.edit.element;
    return requests.ask((requestId) =>
      latest.current.inspectors.send(frameId, { type: 'measure', requestId, selector, text, html, want }),
    );
  };

  const verify = async (t: TrackedEdit, checks: Check[]) => {
    latest.current.clearPreview(t);
    const problems = await problemsOnceSettled(t, checks, measure, latest);
    if (!problems) return;
    const unique = [...new Set(problems)];
    if (unique.length) latest.current.restorePreview(t);
    await latest.current.setStatus(t.edit.id, unique.length ? 'failed' : 'verified', unique.join('; ') || undefined);
  };

  // Start on every edit that's newly applied and has screens to check in; others wait for one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: verify reads the latest options through a ref
  useEffect(() => {
    for (const t of opts.edits) {
      const id = t.edit.id;
      // Only when the local edit is exactly what Claude got: a change made since would be checked, not the applied one.
      if (sendState(t, opts.sent[id]) !== 'applied' || running.current.has(id)) continue;
      const checks = plan(t, opts.frames, opts.connected);
      if (!checks) continue;
      running.current.add(id);
      verify(t, checks)
        .catch((err: Error) => console.warn(`canvas: couldn't check edit ${id}: ${err.message}`))
        .finally(() => running.current.delete(id));
    }
  }, [opts.edits, opts.sent, opts.frames, opts.connected]);

  return requests.answered;
}
