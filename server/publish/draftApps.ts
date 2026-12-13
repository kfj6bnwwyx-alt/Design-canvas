// The app's files that the board's drafts link, copied beside the board (appCopy.ts), and the drafts pointed at them.

import { APP_LIMITS, type AppCopy, appCopier } from './appCopy.ts';
import { type AppFetch, appFetcher } from './appFetch.ts';
import { withAppFiles } from './draftApp.ts';
import type { Plan } from './sources.ts';

type DraftPlan = Extract<Plan, { kind: 'draft' }>;

export interface DraftApps {
  /** The plans, with each draft's links to the app pointed at the copies. */
  plans: Map<string, Plan>;
  /** What was copied and what to say of it; null when there's no draft. */
  copy: AppCopy | null;
}

const isDraft = (plan: Plan | undefined): plan is DraftPlan => plan?.kind === 'draft';

/** Each draft's page once, however many screens show it, in the order they come. */
function draftPages(plans: Map<string, Plan>): Map<string, string> {
  const pages = new Map<string, string>();
  for (const plan of plans.values()) if (isDraft(plan) && !pages.has(plan.slug)) pages.set(plan.slug, plan.html);
  return pages;
}

/**
 * Copy the files the drafts link from the app at `target`, and point the drafts at the copies. With no draft there's
 * nothing to ask for. If the app can't be reached the drafts are as they were, and the copy's notices say so.
 */
export async function copyAppForDrafts(
  plans: Map<string, Plan>,
  target: string | undefined,
  fetchApp: AppFetch = appFetcher(APP_LIMITS.file),
): Promise<DraftApps> {
  const pages = draftPages(plans);
  if (!pages.size) return { plans, copy: null };
  const copier = appCopier(target, fetchApp);
  const pointed = new Map<string, string>();
  // One draft after another: what they share is copied once, and the app is asked of by one thing at a time.
  for (const [slug, html] of pages) pointed.set(slug, await withAppFiles(html, copier));
  const out = new Map<string, Plan>();
  for (const [screen, plan] of plans)
    out.set(screen, isDraft(plan) ? { ...plan, html: pointed.get(plan.slug) ?? plan.html } : plan);
  return { plans: out, copy: copier.result() };
}
