import { useEffect, useRef, useState } from 'react';
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { sendState } from './editSending.ts';
import { isTokenTracked, type TrackedEdit } from './edits.ts';
import { tokenNameOf } from './tokenEdits.ts';
import { tokenDifferences, tokenPlan, tokenWant } from './tokenVerify.ts';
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
  /** What a screen reports its tokens as now; null when it doesn't answer. */
  readTokens: (frameId: string) => Promise<LiveToken[] | null>;
  /** Whether this screen's page has been seen to declare the token: only those are checked. */
  declares: (frame: FrameModel, name: string) => boolean;
  /** Changes when a page is seen to declare something new, so an edit waiting for a screen looks again. */
  learned: number;
}

type Measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => Promise<Measured | null>;

/** What's wrong in the screens right now: how a kind of edit is read back from them. */
type Probe = (t: TrackedEdit, checks: Check[]) => Promise<string[]>;

/** A token edit's screens each say what they compute the token to, and are compared with what was asked for. */
async function tokenProblemsNow(t: TrackedEdit, checks: Check[], readTokens: Options['readTokens']): Promise<string[]> {
  const asked = tokenWant(t);
  if (!asked) return [];
  const problems: string[] = [];
  for (const { frameId } of checks) {
    const read = await readTokens(frameId);
    problems.push(
      ...(read ? tokenDifferences(asked.name, asked.want, read) : [`${asked.name}: a screen didn't answer`]),
    );
  }
  return problems;
}

/** What's wrong in the screens right now, measured one after the other. */
async function problemsNow(t: TrackedEdit, checks: Check[], measure: Measure): Promise<string[]> {
  const problems: string[] = [];
  for (const check of checks) {
    const m = await measure(check.frameId, t, check.expected);
    if (!m?.found) problems.push(`element not found on ${t.edit.element?.page}`);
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
  probe: Probe,
  latest: { current: Options },
): Promise<string[] | null> {
  const id = t.edit.id;
  const until = Date.now() + VERIFY_FOR;
  for (;;) {
    const problems = await probe(t, checks);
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

/** A token edit is read back in every connected screen; there is nothing to say about what each should show, only the token. */
function tokenChecks(t: TrackedEdit, { frames, connected, declares }: Options): Check[] | null {
  const name = tokenNameOf(t);
  if (name === null) return null;
  return tokenPlan(frames, connected, (f) => declares(f, name))?.map((frameId) => ({ frameId, expected: {} })) ?? null;
}

/** How long one read of a screen's tokens may stand in for another's: a round of checks, not the next one. */
const ROUND = 250;

interface SharedReads {
  read: Options['readTokens'];
  /** Drop what was read: a preview has just been taken off, so an earlier read still shows it. */
  forget: () => void;
}

/** A screen's tokens are read once for every token edit that wants them in a round, not once for each. */
export function sharedReads(readTokens: Options['readTokens'], now = () => Date.now()): SharedReads {
  const taken = new Map<string, { at: number; read: Promise<LiveToken[] | null> }>();
  return {
    forget: () => taken.clear(),
    read: (frameId) => {
      const was = taken.get(frameId);
      if (was && now() - was.at < ROUND) return was.read;
      const read = readTokens(frameId);
      taken.set(frameId, { at: now(), read });
      return read;
    },
  };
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
  const [reads] = useState(() => sharedReads((frameId) => latest.current.readTokens(frameId)));

  const measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => {
    if (!t.edit.element) return Promise.resolve(null);
    const { selector, text, html } = t.edit.element;
    return requests.ask((requestId) =>
      latest.current.inspectors.send(frameId, { type: 'measure', requestId, selector, text, html, want }),
    );
  };

  const verify = async (t: TrackedEdit, checks: Check[]) => {
    latest.current.clearPreview(t);
    reads.forget();
    const probe: Probe = isTokenTracked(t)
      ? (edit, found) => tokenProblemsNow(edit, found, reads.read)
      : (edit, found) => problemsNow(edit, found, measure);
    const problems = await problemsOnceSettled(t, checks, probe, latest);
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
      const checks = isTokenTracked(t) ? tokenChecks(t, opts) : plan(t, opts.frames, opts.connected);
      if (!checks) continue;
      running.current.add(id);
      verify(t, checks)
        .catch((err: Error) => console.warn(`canvas: couldn't check edit ${id}: ${err.message}`))
        .finally(() => running.current.delete(id));
    }
  }, [opts.edits, opts.sent, opts.frames, opts.connected, opts.learned]);

  return requests.answered;
}
