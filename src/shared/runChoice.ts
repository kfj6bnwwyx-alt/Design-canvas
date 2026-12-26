import { isObject, str } from './guards.ts';

// What the person chose for the runs they start: the model and how hard it thinks. Claude's alone.

/** The names `claude --model` takes for the latest of each model. The server passes on nothing that isn't here. */
export const MODELS = ['fable', 'opus', 'sonnet', 'haiku'] as const;
export type Model = (typeof MODELS)[number];

/** What `claude --effort` takes. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];

/** Left to Claude Code: no flag is passed. */
export const DEFAULT = 'default';

/** What to run with; what's missing is left to Claude Code. */
export interface RunChoice {
  model?: Model;
  effort?: Effort;
}

/** One of these, undefined for the default, or null for anything else. */
function oneOf<T extends string>(known: readonly T[], v: unknown): T | undefined | null {
  if (v === undefined || v === DEFAULT) return undefined;
  return known.find((k) => k === v) ?? null;
}

/** A choice from untrusted JSON, or null when any of it isn't one the canvas offers: it's refused, never guessed at. */
export function parseRunChoice(v: unknown): RunChoice | null {
  if (v === undefined) return {};
  if (!isObject(v)) return null;
  const model = oneOf(MODELS, v.model);
  const effort = oneOf(EFFORTS, v.effort);
  if (model === null || effort === null) return null;
  return { ...(model && { model }), ...(effort && { effort }) };
}

/** What a request whose choice was refused is told. */
export const BAD_CHOICE = "That model or effort isn't one the canvas offers.";

/** What a turn ran with: the model as the run itself named it, and the effort when one was chosen. */
export interface RanWith {
  model?: string;
  effort?: Effort;
}

/** A model's full name (`claude-opus-5-5`, a Bedrock address, `[1m]` at its end): shown, never passed on. */
const MODEL_NAME = /^[\w.:/@[\]-]+$/;
export const isModelName = (v: unknown): v is string => str(v, 200) && MODEL_NAME.test(v);

/** From untrusted JSON (the saved conversation, a server event); undefined when it says nothing. */
export function parseRanWith(v: unknown): RanWith | undefined {
  if (!isObject(v)) return undefined;
  const effort = EFFORTS.find((e) => e === v.effort);
  const ran = { ...(isModelName(v.model) && { model: v.model }), ...(effort && { effort }) };
  return ran.model || ran.effort ? ran : undefined;
}
