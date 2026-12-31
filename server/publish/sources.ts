// How each screen of a published board is shown (SPEC.md phase 8): a draft is copied, a page on a public site is framed
// live, and anything else is a picture taken when publishing. Decided here from what's already been found out, so it's
// tested without a network or a browser.

import type { FrameModel } from '../../src/model/board.ts';
import { DRAFT_BASE, draftSlug } from '../../src/shared/drafts.ts';
import { publicPage } from '../../src/shared/privacy.ts';
import { isPublicUrl } from '../../src/shared/published.ts';
import type { ShadowStyle, TokenValue } from '../screenshot.ts';
import { withoutAddresses, withoutCredentials } from './addresses.ts';
import type { Landing } from './redirects.ts';

/** Whether a site lets another site frame it, as its answer said. */
export type Framing = 'allowed' | 'refused' | { unreachable: string };

/** A draft's HTML, or why it can't be copied. */
export type DraftRead = { html: string } | { why: string };

/**
 * How a screen will be shown, before any picture is taken. A picture is from the dev server unless `site` says it's from
 * the public site, which is the only address the board may name.
 */
export type Plan =
  | { kind: 'draft'; slug: string; html: string }
  | {
      kind: 'live';
      url: string /** The address asked for, when the page redirects to this one. */;
      from?: string /** Why a redirect wasn't followed. */;
      kept?: string;
    }
  | {
      kind: 'capture';
      url: string;
      site?: true /** The unsent edits' stylesheet, with `--unsent-edits`. */;
      css?: string /** And those inside web components' shadow roots. */;
      shadow?: ShadowStyle[];
      /** With `--unsent-edits`: the waiting token values a picture wears. */
      tokens?: TokenValue[];
    }
  | { kind: 'none'; why: string };

export interface Facts {
  /** The drafts screens show, by slug. */
  drafts: Map<string, DraftRead>;
  site?: string;
  target?: string;
  /** For each address on the site, whether it may be framed. */
  framing: Map<string, Framing>;
  /** For each address on the site that redirects, where it ends, or why the first address was kept. */
  landed?: Map<string, Landing>;
  /** Why no picture can be taken here, when none can. */
  noCapture?: string;
}

export const NO_ADDRESS =
  'It’s a page of the app, and there was nowhere to get it from: pass --site with the address it’s deployed at, or ' +
  '--target with a dev server that’s running, to take a picture of it.';

const none = (why: string): Plan => ({ kind: 'none', why });

/** A page on the site. A site at `/repo/` has its pages under that, as a project on GitHub Pages does. */
export function siteUrl(site: string, page: string): string {
  const base = new URL(site);
  return new URL(base.pathname.replace(/\/+$/, '') + page, base.origin).href;
}

/** A page on the dev server, which serves the app at its root as the canvas does. */
const targetUrl = (target: string, page: string): string => new URL(page, target).href;

/**
 * What the board says a picture was of: a page of the public site by its address, with no password in it, and a page of
 * the dev server only by its path, since the board is public and the dev server's address is nobody's business.
 */
function pictureOf(plan: { url: string; site?: true }): string {
  if (plan.site) return publicPage(withoutCredentials(plan.url));
  const { pathname, search } = new URL(plan.url);
  return `${publicPage(pathname + search)} from the dev server`;
}

/** Why no picture was taken, for the public board: with no address in the reason, which is often an error's message. */
export const noPicture = (plan: { url: string; site?: true }, why: string): string =>
  `No picture could be taken of ${pictureOf(plan)}: ${withoutAddresses(why)}`;

function capture(plan: { url: string; site?: true }, facts: Facts, why = ''): Plan {
  if (facts.noCapture) return none(`${why}${noPicture(plan, facts.noCapture)}`);
  return { kind: 'capture', ...plan };
}

/** A live screen: at the address its page ends at when that is the same site, else at the one asked for, with why. */
function live(url: string, landed: Landing | undefined): Plan {
  if (!landed) return { kind: 'live', url };
  return 'url' in landed ? { kind: 'live', url: landed.url, from: url } : { kind: 'live', url, kept: landed.kept };
}

function fromSite(url: string, facts: Facts): Plan {
  const framing = facts.framing.get(url);
  if (framing === 'allowed' && isPublicUrl(url)) return live(url, facts.landed?.get(url));
  const shown = publicPage(withoutCredentials(url));
  if (framing === 'refused') return capture({ url, site: true }, facts, `${shown} refuses to be shown in a frame. `);
  const why = typeof framing === 'object' ? withoutAddresses(framing.unreachable) : 'it wasn’t checked';
  return none(`${shown} didn’t answer (${why}).`);
}

function fromDraft(slug: string, facts: Facts): Plan {
  const read = facts.drafts.get(slug);
  if (read && 'html' in read) return { kind: 'draft', slug, html: read.html };
  return none(read?.why ?? `Its draft, .canvas/drafts/${slug}.html, is gone.`);
}

/** How this screen will be shown. */
export function planScreen(frame: FrameModel, facts: Facts): Plan {
  const slug = draftSlug(frame.path);
  if (slug) return fromDraft(slug, facts);
  if (frame.path.startsWith(DRAFT_BASE)) return none('Its page isn’t a draft the canvas can name.');
  if (facts.site) return fromSite(siteUrl(facts.site, frame.path), facts);
  if (facts.target) return capture({ url: targetUrl(facts.target, frame.path) }, facts);
  return none(NO_ADDRESS);
}

/** The site's addresses the board's screens would frame, each once, to check before deciding. */
export function siteAddresses(frames: FrameModel[], site: string | undefined): string[] {
  if (!site) return [];
  return [...new Set(frames.filter((f) => !f.path.startsWith(DRAFT_BASE)).map((f) => siteUrl(site, f.path)))];
}

/** Whether any screen needs a picture taken, so a browser is worth opening. */
export const needsCapture = (frames: FrameModel[], facts: Omit<Facts, 'noCapture'>): boolean =>
  frames.some((f) => planScreen(f, facts).kind === 'capture');

/** How a screen will be shown, in a few words for the person publishing. */
export function describePlan(plan: Plan, size: { width: number; height: number }): string {
  if (plan.kind === 'draft') return `draft, copied from .canvas/drafts/${plan.slug}.html`;
  if (plan.kind === 'live') return `live, framed from ${plan.url}${liveNote(plan)}`;
  if (plan.kind === 'capture') return `a picture of ${withoutCredentials(plan.url)} at ${size.width}×${size.height}`;
  return `not shown: ${plan.why}`;
}

/** What a redirect did to a live screen, in the summary. */
function liveNote(plan: { url: string; from?: string; kept?: string }): string {
  if (plan.from) return ` (${plan.from} redirects there, so the board can inspect it)`;
  return plan.kept ? ` (${plan.kept}, so the screen keeps this address and can be looked at but not inspected)` : '';
}
