import type { AskRequest, WaitReason } from '../../src/shared/claude.ts';
import { type Edit, isTokenEdit } from '../../src/shared/edit.ts';
import { pageKey } from '../../src/shared/paths.ts';

/**
 * What a request is about, as keys: a page, a document, the design tokens, the edits waiting. `whole` is the project as
 * a whole, for a request that doesn't say. It predicts which files a run will touch and can't know: two pages can share
 * a component, which the file claims (fileClaims.ts) are there for.
 */
export type Scope = 'whole' | ReadonlySet<string>;

const pageScope = (page: string) => `page:${pageKey(page)}`;

/**
 * What a send is about: the pages of the edits waiting for whoever asks next, and the tokens. Every send also shares a
 * key with every other, since a run takes all the edits there are: a second one beside it would find none.
 */
function sendScope(waiting: Edit[]): Scope {
  if (!waiting.length) return 'whole';
  return new Set(['edits', ...waiting.map((e) => (isTokenEdit(e) ? 'tokens' : pageScope(e.element.page)))]);
}

export function scopeOf(request: AskRequest | undefined, waiting: Edit[]): Scope {
  if (!request) return 'whole';
  // It writes a file of its own and changes each page it goes in, wherever those are.
  if (request.make || request.sheet) return 'whole';
  // The component's file is every page's that uses it.
  if (request.component && request.pick) return 'whole';
  if (request.edits) return sendScope(waiting);
  const { target, pick, thread } = request;
  const keys = [
    ...(target ? [pageScope(target.page)] : []),
    ...(pick ? [pageScope(pick.page)] : []),
    ...(thread?.doc ? [`doc:${thread.doc}`] : []),
  ];
  return keys.length ? new Set(keys) : 'whole';
}

/** The things two requests are both about; none when either is the whole project. */
const shared = (a: Scope, b: Scope): string[] =>
  a === 'whole' || b === 'whole' ? [] : [...a].filter((key) => b.has(key));

/** Why a request waits for this one, which is running, or undefined when it needn't. */
export function waitsFor(waiting: Scope, running: Scope): WaitReason | undefined {
  if (waiting === 'whole') return 'whole';
  if (running === 'whole') return 'project';
  const both = shared(waiting, running);
  if (!both.length) return undefined;
  if (both.some((key) => key.startsWith('page:'))) return 'page';
  return both.some((key) => key.startsWith('doc:')) ? 'document' : 'edits';
}

/** Whether two requests could be after the same thing, so that one waits for the other. */
export function overlaps(a: Scope, b: Scope): boolean {
  return a === 'whole' || b === 'whole' || shared(a, b).length > 0;
}
