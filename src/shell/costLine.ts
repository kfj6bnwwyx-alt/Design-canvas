import type { RanWith } from '../shared/runChoice.ts';
import type { RunCost } from '../shared/runCost.ts';

const units = (n: number, unit: string, rest: number, restUnit: string) =>
  rest ? `${n} ${unit} ${rest} ${restUnit}` : `${n} ${unit}`;

/** A time in the two units that matter. */
export function took(ms: number): string {
  if (ms < 1000) return 'under 1 s';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return units(Math.floor(s / 60), 'min', s % 60, 's');
  const min = Math.round(s / 60);
  return units(Math.floor(min / 60), 'h', min % 60, 'min');
}

const SHORT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const FULL = new Intl.NumberFormat('en');

/** What a finished turn took, in one line. */
export function costLine({ ms, tokens }: RunCost): string {
  const counts = tokens ? ` · ${SHORT.format(tokens.in)} tokens in, ${SHORT.format(tokens.out)} out` : '';
  return `Took ${took(ms)}${counts}`;
}

/** What the line's numbers count. */
export function costTitle({ tokens }: RunCost): string {
  const time = 'The time includes waiting for your answers.';
  if (!tokens) return time;
  const cached = tokens.cached ? `, ${FULL.format(tokens.cached)} of them from the cache` : '';
  return `${FULL.format(tokens.in)} tokens read${cached}, and ${FULL.format(tokens.out)} written. ${time}`;
}

/** What a finished turn ran with, or null when that isn't known. */
export function ranLine({ model, effort }: RanWith = {}): string | null {
  const parts = [...(model ? [model] : []), ...(effort ? [`${effort} effort`] : [])];
  return parts.length ? `Ran with ${parts.join(', ')}` : null;
}
