// Selectors that reach across a shadow root's boundary, read as text: `matches()` can't be asked a `:host` or a
// `::slotted` question, so each is split into what to ask the host or the slot and what to ask the element. A part that
// could never match, or whose reading isn't certain, comes back null and is left out.

import { isBalanced } from '../shared/tokens.ts';
import { closeOf, splitList } from './specificity.ts';

/** A selector that starts at the host: what to ask the host, and what is asked inside its root (`''`: the host itself). */
export interface HostPart {
  host: string;
  rest: string;
  /** `:host > x`: only the root's own children. */
  child: boolean;
}

const START = /^:host(-context)?(?![\w-])/i;
const COMBINATOR = /^\s*(>?)\s*/;
/** The argument of `:host(...)` and where it ends; `''` for none, null when it can't be read. */
function argumentOf(part: string, at: number): { arg: string; end: number } | null {
  if (part[at] !== '(') return { arg: '', end: at };
  const end = closeOf(part, at);
  const arg = part.slice(at + 1, end - 1).trim();
  return part[end - 1] === ')' && arg && isBalanced(arg) ? { arg, end } : null;
}

function hostCondition(context: boolean, arg: string): string | null {
  if (!arg) return context ? null : ':is(*)';
  return context ? `:is(${arg}, ${arg} *)` : `:is(${arg})`;
}

/**
 * What follows the host: nothing, or a descendant or child inside the root. A pseudo-class glued on (`:host:hover`,
 * `:host(.x):hover`) is one of the glued forms: Chrome applies no such rule (`:host(.x:hover)` is what works), so it
 * is left out like `:host.x`.
 */
function inside(tail: string): { rest: string; child: boolean } | null {
  if (!tail) return { rest: '', child: false };
  const [gap, child] = COMBINATOR.exec(tail) as RegExpExecArray;
  const rest = tail.slice(gap.length).trim();
  // Glued on (`:host.on`), a sibling of the host, or a combinator with nothing after it.
  if (!gap || !rest || /^[~+]/.test(rest)) return null;
  return { rest, child: child === '>' };
}

export function readHost(part: string): HostPart | null {
  const start = START.exec(part);
  if (!start) return null;
  const argument = argumentOf(part, start[0].length);
  if (!argument) return null;
  const condition = hostCondition(!!start[1], argument.arg);
  const after = condition === null ? null : inside(part.slice(argument.end));
  return after && { host: condition as string, ...after };
}

/** A `::slotted()` selector: what the slot must be, and what the element slotted into it must be. */
export function readSlotted(part: string): { slot: string; arg: string } | null {
  const at = part.indexOf('::slotted(');
  if (at < 0) return null;
  const open = at + '::slotted'.length;
  const end = closeOf(part, open);
  const arg = part.slice(open + 1, end - 1).trim();
  if (part[end - 1] !== ')' || !arg || part.slice(end).trim()) return null;
  const before = part.slice(0, at);
  // After a combinator it is any slot so placed; written on, it is the slot itself.
  return { slot: /(^|[\s>+~])$/.test(before) ? `${before}*` : before, arg };
}

export const reachesAcross = (selector: string): boolean =>
  selector.includes(':host') || selector.includes('::slotted');

/** A rule nested in a `:host` or `::slotted` rule, written as the one selector it stands for. */
export function composeNested(parent: string, child: string): string {
  return splitList(child)
    .flatMap((part) =>
      splitList(parent).map((outer) => (part.includes('&') ? part.replaceAll('&', outer) : `${outer} ${part}`)),
    )
    .join(', ');
}
