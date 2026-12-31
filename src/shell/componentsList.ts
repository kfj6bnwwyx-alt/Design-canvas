// The words and order of the Components view (SPEC.md "The Components view"). Pure.

import type { FrameModel } from '../model/board.ts';
import type { ComponentDetail, ListedComponent, Part, PartKind } from '../shared/components.ts';
import { samePage } from '../shared/paths.ts';
import { isRoutePattern, routeAt } from '../shared/routePatterns.ts';

/** The most used first, then by name; those whose name or file has what was typed. */
export function componentsList(list: ListedComponent[], query: string): ListedComponent[] {
  const wanted = query.trim().toLowerCase();
  return list
    .filter((c) => !wanted || c.name.toLowerCase().includes(wanted) || c.file.toLowerCase().includes(wanted))
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name) || a.file.localeCompare(b.file));
}

/** How many files use one: that many at least, where not all of the code was read. */
export function filesText(files: number, complete = true): string {
  if (files === 0) return 'No uses found';
  return `Used in ${complete ? '' : 'at least '}${files} ${files === 1 ? 'file' : 'files'}`;
}

export interface Section {
  title: string;
  parts: Part[];
  /** The section of the tokens its file names, which has no parts. */
  tokens?: string[];
  advice?: string;
}

const MOST_SLOTS = 4;

/** The sections a component's page has, only those with something in them. */
export function sections({ parts, tokens }: ComponentDetail): Section[] {
  const of = (title: string, kind: PartKind): Section => ({ title, parts: parts.filter((p) => p.kind === kind) });
  const slots = of('Slots', 'slot');
  if (slots.parts.length > MOST_SLOTS) slots.advice = 'Many slots. It may be easier as two components.';
  return [
    of('Variants', 'variant'),
    of('States', 'state'),
    of('Content', 'content'),
    slots,
    { title: 'Tokens', parts: [], tokens },
    of('Other props', 'other'),
  ].filter((s) => s.parts.length > 0 || (s.tokens?.length ?? 0) > 0);
}

/** What the places that use it give a prop: each value written and how often, then how often code works it out. */
export function usedText({ used, inCode }: Part): string {
  const said = used.map(({ value, count }) => `${value} ×${count}`);
  if (inCode > 0) said.push(`set in code ×${inCode}`);
  return said.join(', ');
}

const shows = (frame: string, route: string): boolean => {
  if (!isRoutePattern(route)) return samePage(frame, route);
  return routeAt({ paths: [], patterns: [route] }, frame) !== null;
};

/** The screen that shows the page at an address or a route, an ordinary one before a variant. */
export function screenFor(route: string | undefined, frames: FrameModel[]): string | null {
  if (!route) return null;
  const on = frames.filter((f) => shows(f.path, route));
  return (on.find((f) => !f.variant) ?? on[0])?.id ?? null;
}

export const copyName = ({ name, file }: { name: string; file: string }): string => `${name} · ${file}`;

/** What Claude is asked for. The name and file are the project's own text, so they are quoted as data. */
export const describePrompt = ({ name, file }: { name: string; file: string }): string =>
  `Describe the component ${JSON.stringify(name)} in the file ${JSON.stringify(file)} in one or two plain sentences, ` +
  'as a comment straight above it in the code. Change nothing else.';
