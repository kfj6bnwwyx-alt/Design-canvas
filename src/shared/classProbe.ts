// Asking a page what a utility class does to a box, for the values the canvas can't read from source: a Bootstrap
// variable its Sass reader couldn't work out (`p-3`'s padding, `text-brand`'s colour) and a Tailwind name that no theme
// the canvas read names (is `bg-noise` a colour?). The shell asks for a few classes with the property to read, the
// inspector tries each on a hidden box of its own and says what the property came to or that the class did nothing,
// and the shell checks every answer as it would any message from a page.

import { str } from './guards.ts';

/** The most classes one question may hold: a page is asked for a handful of utilities, never a sweep. */
export const MAX_PROBE = 24;

/** The properties a class may be asked about. */
export const PROBE_PROPS = ['padding-top', 'font-size', 'border-top-left-radius', 'color', 'background-color'] as const;
export type ProbeProp = (typeof PROBE_PROPS)[number];

/** A utility class's name: letters, digits, `-` and `_`, starting with a letter. No variant, slash or bracket. */
export const PROBE_CLASS = /^[a-z][\w-]{0,63}$/i;

export interface ProbeAsk {
  cls: string;
  prop: ProbeProp;
}

/** What one class did: the value its property came to, or null when it changed nothing on the page. */
export interface ProbeAnswer {
  cls: string;
  value: string | null;
}

export const isProbeProp = (v: unknown): v is ProbeProp => (PROBE_PROPS as readonly unknown[]).includes(v);

/** The longest value kept for an answer. */
export const MAX_PROBE_VALUE = 200;

/** Whether an answer has the shape of one. */
export const isProbeAnswer = (v: unknown): v is ProbeAnswer => {
  if (typeof v !== 'object' || v === null) return false;
  const a = v as Record<string, unknown>;
  return str(a.cls, 64) && (a.value === null || str(a.value, MAX_PROBE_VALUE));
};

/** Whether a question is one an inspector may answer. */
export const isProbeAsk = (v: unknown): v is ProbeAsk => {
  if (typeof v !== 'object' || v === null) return false;
  const a = v as Record<string, unknown>;
  return typeof a.cls === 'string' && PROBE_CLASS.test(a.cls) && isProbeProp(a.prop);
};
