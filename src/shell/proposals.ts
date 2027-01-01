import type { FrameModel } from '../model/board.ts';
import type { Scope } from '../model/edits.ts';
import { DEFAULT_DEVICE, DEVICES } from '../model/viewport.ts';
import { type NamedThing, resolveName } from '../shared/names.ts';
import type { ShellOutcome } from '../shared/outcome.ts';
import { samePage } from '../shared/paths.ts';
import type { Proposal, ScreenRequest } from '../shared/proposal.ts';
import { acting } from './pageKey.ts';

export const scopeOf = (breakpoint?: string): Scope | null => {
  const device = breakpoint ? DEVICES.find((d) => d.name === breakpoint) : undefined;
  return device ? { breakpoint: device.name, media: device.media } : null;
};

/** The screen a proposal names: a copied screen name, a page path, or else the active screen. */
export function sourceFrame(p: Proposal, frames: FrameModel[], names: NamedThing[], active?: FrameModel) {
  const found = resolveName(
    names.filter((n) => n.kind === 'screen'),
    p.screen,
  );
  const byName = 'match' in found ? frames.find((f) => f.id === found.match.frameId) : undefined;
  const byPath = p.screen.startsWith('/') ? frames.find((f) => !f.variant && samePage(f.path, p.screen)) : undefined;
  return byName ?? byPath ?? active;
}

/**
 * A screen already showing what's asked for (an ordinary one, on that page at that size, or with `anySize` at any), so
 * none is added twice.
 */
export function existingScreen(r: ScreenRequest, frames: FrameModel[]): FrameModel | undefined {
  const device = r.device ?? DEFAULT_DEVICE.name;
  const showing = frames.filter((f) => !f.variant && samePage(f.path, r.page));
  return showing.find((f) => f.device === device) ?? (r.anySize ? showing[0] : undefined);
}

/** The screen a new option is for: an ordinary one, on that page. */
export const optionSource = (optionOf: string | undefined, frames: FrameModel[]): FrameModel | undefined =>
  optionOf ? frames.find((f) => !f.variant && !f.optionOf && samePage(f.path, optionOf)) : undefined;

/**
 * Tell the server how a request it sent came out, so the tool Claude called can say. `data` is the event that asked. A
 * failure to report only leaves that tool saying the canvas never answered.
 */
export function answerWith(data: unknown, outcome: Promise<ShellOutcome>): void {
  const requestId = (data as { requestId?: unknown }).requestId;
  outcome
    .catch((err: Error): ShellOutcome => ({ error: err.message }))
    .then((said) =>
      acting('/__canvas/api/proposal-outcome', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ requestId, ...said }),
      }),
    )
    .catch((err: Error) => console.warn(`canvas: couldn't report an outcome: ${err.message}`));
}
