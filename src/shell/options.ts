// Options to choose between: screens Claude drew for another screen (`optionOf`) and variants of it (`variant.of`).
// Picking one keeps it and removes the rest.

import { type FrameModel, frameLabel } from '../model/board.ts';
import type { OptionMark } from '../model/boardChanges.ts';
import type { AskRequest } from '../shared/claude.ts';
import { addsText } from '../shared/componentOptions.ts';
import { sheetAt } from '../shared/componentSheet.ts';
import { draftSlug } from '../shared/drafts.ts';

const sourceId = (f: FrameModel) => f.optionOf ?? f.variant?.of;

/** How a screen takes part in a choice: it's an option, or it's the screen they're options for. */
export type ChoiceRole = 'option' | 'source';

/** Every screen in a choice. A screen whose source is gone isn't in one any more. */
export function choiceRoles(frames: FrameModel[]): Record<string, ChoiceRole> {
  const ids = new Set(frames.map((f) => f.id));
  const roles: Record<string, ChoiceRole> = {};
  for (const f of frames) {
    const of = sourceId(f);
    if (!of || !ids.has(of)) continue;
    roles[f.id] = 'option';
    roles[of] = 'source';
  }
  return roles;
}

/**
 * Whether a choice can be decided now. While Claude is working, the options are still being drawn and replaced, so
 * picking one would remove the others just as more arrive; it opens up when the run ends, or is stopped.
 */
export const canPick = (runWorking: boolean): boolean => !runWorking;

/** The part in a choice that shows a button to decide it: the screen's role, once nothing is being drawn. */
export const pickRole = (role: ChoiceRole | undefined, runWorking: boolean): ChoiceRole | undefined =>
  canPick(runWorking) ? role : undefined;

export interface PickPlan {
  source: FrameModel;
  winner: FrameModel;
  /** Screens that come off the board. */
  remove: FrameModel[];
  /**
   * What follows: nothing (the screen as it was won); the draft takes on the winner's page (`adopt`); the app gets
   * built like the winning draft (`build`); the component the winner is an option of is changed, for every use
   * (`component`); the winning variant's edits go to Claude (`send`); or none of it, since which component it is an
   * option of has been lost (`lost`).
   */
  next: 'nothing' | 'adopt' | 'build' | 'component' | 'send' | 'lost';
}

/**
 * An option drawn again: what it isn't said to be now it still is, so a tweak doesn't lose which component it is of.
 * Drawn for another screen it is of the component that screen's other options are of, or of none.
 */
export function redrawnAs(
  optionOf: string,
  said: Pick<FrameModel, 'adds' | 'component'>,
  was: FrameModel,
  frames: readonly FrameModel[],
): OptionMark {
  const isAsItWas = was.optionOf === optionOf;
  const beside = frames.find((f) => f.id !== was.id && f.optionOf === optionOf && f.component);
  return {
    optionOf,
    adds: said.adds ?? (isAsItWas ? was.adds : undefined),
    component: said.component ?? (isAsItWas ? was : beside)?.component,
  };
}

/** What picking this screen means, or null if it isn't in a choice. */
export function planPick(frames: FrameModel[], winnerId: string): PickPlan | null {
  const winner = frames.find((f) => f.id === winnerId);
  if (!winner) return null;
  const source = frames.find((f) => f.id === (sourceId(winner) ?? winner.id));
  if (!source) return null;
  const options = frames.filter((f) => sourceId(f) === source.id);
  if (!options.length) return null;
  if (winner === source) return { source, winner, remove: options, next: 'nothing' };
  const others = options.filter((f) => f !== winner);
  if (winner.variant) return { source, winner, remove: others, next: 'send' };
  // It stays, for the component to be compared with once it is changed.
  if (winner.component) return { source, winner, remove: others, next: 'component' };
  // Building it as a page would be building the sheet's.
  if (sheetAt(source.path.split(/[?#]/)[0]) !== null) return { source, winner, remove: [], next: 'lost' };
  // A draft becomes its winner, in its own place. An app's page has to be built, so the winner stays to work from.
  return draftSlug(source.path)
    ? { source, winner, remove: options, next: 'adopt' }
    : { source, winner, remove: others, next: 'build' };
}

/** What picking does, on its button. */
export function pickTitle(
  pick: 'source' | 'option',
  { component, adds }: Pick<FrameModel, 'component' | 'adds'>,
): string {
  if (pick === 'source') return 'Keep this as it is and remove the options';
  if (!component) return 'Keep this one and remove the others';
  const more = addsText(adds);
  return `Have ${component.name} changed to look like this everywhere it is used, and remove the others${more ? `. ${more}` : ''}`;
}

/** The option that was picked, and the screen it was picked for. */
export const pickTarget = ({ source, winner }: Pick<PickPlan, 'source' | 'winner'>) => ({
  pick: { name: frameLabel(winner), page: winner.path },
  target: { page: source.path, device: source.device, name: frameLabel(source) },
});

/**
 * Asking Claude to build the winner. The prompt is what the panel shows; the winner's name and page come off the board,
 * so they go in `pick` for the server to word for the model, not in anything read as an instruction.
 */
export const buildRequest = ({ source, winner }: Pick<PickPlan, 'source' | 'winner'>): AskRequest => ({
  prompt: `Build the option I picked: ${frameLabel(winner)}`,
  mode: 'change',
  ...pickTarget({ source, winner }),
});
