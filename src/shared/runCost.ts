import { isObject } from './guards.ts';

/** The tokens a run's model calls took. */
export interface RunTokens {
  /** What it read: the conversation is read again at each step, so most of it is `cached`. */
  in: number;
  /** How many of `in` came from the cache. */
  cached: number;
  /** What it wrote. */
  out: number;
}

/** What a request took. Never money: on a plan a figure would be a guess. */
export interface RunCost {
  /** From its start to its end, in ms, the person's answers included. */
  ms: number;
  /** Missing where the agent doesn't say. */
  tokens?: RunTokens;
}

/** Past these a number is a mistake, not a run. */
const MAX_TOKENS = 1e12;
const MAX_MS = 30 * 24 * 60 * 60 * 1000;

export const isTokenCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_TOKENS;

function parseTokens(v: unknown): RunTokens | undefined {
  if (!isObject(v)) return undefined;
  const { in: read, cached, out } = v;
  if (!isTokenCount(read) || !isTokenCount(cached) || !isTokenCount(out)) return undefined;
  return cached <= read && read + out > 0 ? { in: read, cached, out } : undefined;
}

/** What a turn took, from untrusted JSON (the saved conversation, a server event). */
export function parseCost(v: unknown): RunCost | undefined {
  if (!isObject(v) || typeof v.ms !== 'number' || !(v.ms >= 0 && v.ms <= MAX_MS)) return undefined;
  const tokens = parseTokens(v.tokens);
  return { ms: v.ms, ...(tokens && { tokens }) };
}
