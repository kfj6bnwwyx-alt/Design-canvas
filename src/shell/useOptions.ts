import { useRef } from 'react';
import { type FrameModel, frameLabel } from '../model/board.ts';
import type { AskRequest } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { buildRequest, canPick, type PickPlan, planPick } from './options.ts';

interface Options {
  frames: FrameModel[];
  /** A run is going: nothing is picked until it ends. */
  working: boolean;
  /** A step of its own for undo, ahead of the changes. */
  checkpoint: () => void;
  removeFrames: (ids: string[]) => void;
  updateFrame: (id: string, patch: Partial<FrameModel>) => void;
  /** A removed variant takes its edits with it. */
  discardVariant: (frame: FrameModel) => void;
  sendVersion: (frameId: string) => Promise<void>;
  readDraft: (slug: string) => Promise<string | null>;
  replaceDraft: (slug: string, html: string) => Promise<void>;
  select: (frameId: string) => void;
  ask: (request: AskRequest) => Promise<unknown>;
  /** Has the component the winner is an option of changed to look like it. */
  changeComponent: (plan: PickPlan) => Promise<unknown>;
}

interface Adoption {
  slug: string;
  html: string;
}

const lostWhy = (winner: FrameModel): string =>
  `The canvas no longer knows which component “${frameLabel(winner)}” is an option of, so it can’t be picked. Explore options of the component again.`;

/** The page that moves into the source draft, read before anything changes so a missing file leaves the board as it was. */
async function pageToAdopt(plan: PickPlan, readDraft: Options['readDraft']): Promise<Adoption | null> {
  if (plan.next !== 'adopt') return null;
  const winnerSlug = draftSlug(plan.winner.path);
  const slug = draftSlug(plan.source.path);
  const html = winnerSlug ? await readDraft(winnerSlug) : null;
  if (!html || !slug) throw new Error(`The file behind "${frameLabel(plan.winner)}" is gone, so it can't be picked.`);
  return { slug, html };
}

/** The screens that lost come off the board, and what's left is selected. */
function takeOffBoard(plan: PickPlan, o: Options): void {
  o.checkpoint();
  for (const f of plan.remove) if (f.variant) o.discardVariant(f);
  o.removeFrames(plan.remove.map((f) => f.id));
  o.select(plan.next === 'adopt' || plan.next === 'nothing' ? plan.source.id : plan.winner.id);
}

/** What the winning takes, once the board is settled. */
async function followUp(plan: PickPlan, adoption: Adoption | null, o: Options): Promise<void> {
  if (adoption) await o.replaceDraft(adoption.slug, adoption.html);
  if (plan.next === 'send') await o.sendVersion(plan.winner.id);
  if (plan.next === 'build') {
    o.updateFrame(plan.winner.id, { optionOf: undefined });
    await o.ask(buildRequest(plan));
  }
  if (plan.next === 'component') {
    o.updateFrame(plan.winner.id, { optionOf: undefined });
    await o.changeComponent(plan);
  }
}

/** Choosing between options: the winner stays and the losers come off the board. Undo brings them back. */
export function useOptions(o: Options) {
  // Until the board is drawn without the options that lost, another could be picked, for a second run.
  const picking = useRef(false);
  return async (winnerId: string) => {
    if (!canPick(o.working) || picking.current) return;
    const plan = planPick(o.frames, winnerId);
    if (!plan) return;
    if (plan.next === 'lost') throw new Error(lostWhy(plan.winner));
    picking.current = true;
    try {
      const adoption = await pageToAdopt(plan, o.readDraft);
      takeOffBoard(plan, o);
      await followUp(plan, adoption, o);
    } finally {
      picking.current = false;
    }
  };
}
