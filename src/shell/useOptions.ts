import type { AskRequest } from '../shared/claude.ts';
import { draftSlug } from '../shared/drafts.ts';
import { type FrameModel, frameLabel } from './board.ts';
import { type PickPlan, planPick } from './options.ts';

interface Options {
  frames: FrameModel[];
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
}

const buildRequest = ({ source, winner }: PickPlan): AskRequest => ({
  prompt:
    `I picked the option "${frameLabel(winner)}" (${winner.path}) for ${source.path}. ` +
    `Build it in source, then call promote_draft to swap the draft for the built page.`,
  mode: 'change',
  target: { page: source.path, device: source.device, name: frameLabel(source) },
});

/** Choosing between options: the winner stays and the losers come off the board. Undo brings them back. */
export function useOptions(o: Options) {
  return async (winnerId: string) => {
    const plan = planPick(o.frames, winnerId);
    if (!plan) return;
    const { source, winner } = plan;
    // Read before anything changes, so a winner whose file is gone leaves the board as it was.
    const winnerSlug = plan.next === 'adopt' ? draftSlug(winner.path) : null;
    const sourceSlug = draftSlug(source.path);
    const html = winnerSlug ? await o.readDraft(winnerSlug) : null;
    if (plan.next === 'adopt' && (!html || !sourceSlug)) {
      throw new Error(`The file behind "${frameLabel(winner)}" is gone, so it can't be picked.`);
    }

    o.checkpoint();
    for (const f of plan.remove) if (f.variant) o.discardVariant(f);
    o.removeFrames(plan.remove.map((f) => f.id));
    o.select(plan.next === 'adopt' || plan.next === 'nothing' ? source.id : winner.id);

    if (plan.next === 'adopt' && html && sourceSlug) await o.replaceDraft(sourceSlug, html);
    if (plan.next === 'send') await o.sendVersion(winner.id);
    if (plan.next === 'build') {
      o.updateFrame(winner.id, { optionOf: undefined });
      await o.ask(buildRequest(plan));
    }
  };
}
