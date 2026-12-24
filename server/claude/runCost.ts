import { isObject } from '../../src/shared/guards.ts';
import { isTokenCount, type RunTokens } from '../../src/shared/runCost.ts';

/** A count that may be left out, or null. */
const orNone = (v: unknown) => v ?? 0;

/**
 * The tokens in the `usage` of a result line, which counts that result's own model calls: not the conversation carried
 * on, nor a subagent's (its `modelUsage` has those, but adds up the whole conversation). Undefined for anything that
 * isn't plainly a count, and for all zeros, which is what a result with nothing to say gives.
 */
export function tokensOf(usage: unknown): RunTokens | undefined {
  if (!isObject(usage)) return undefined;
  const { input_tokens: fresh, output_tokens: out } = usage;
  const written = orNone(usage.cache_creation_input_tokens);
  const cached = orNone(usage.cache_read_input_tokens);
  if (!isTokenCount(fresh) || !isTokenCount(out) || !isTokenCount(written) || !isTokenCount(cached)) return undefined;
  const read = fresh + written + cached;
  return read + out > 0 ? { in: read, cached, out } : undefined;
}

/** A run can give more than one result, each for what came since the last. */
export function addTokens(a: RunTokens | undefined, b: RunTokens | undefined): RunTokens | undefined {
  if (!a || !b) return a ?? b;
  return { in: a.in + b.in, cached: a.cached + b.cached, out: a.out + b.out };
}
