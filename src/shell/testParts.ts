// For the tests of where the boundaries are mounted: a part stood in for by one that fails when it's told to.
import { createElement, type ReactNode } from 'react';

/** The parts that fail, by name. A test file puts names in and takes them out. */
export const broken = new Set<string>();

/** A stand-in for the part `name`: an empty mark, or a throw. */
export const standIn =
  (name: string) =>
  ({ children }: { children?: ReactNode } = {}) => {
    if (broken.has(name)) throw new Error(`${name} failed`);
    return createElement('i', { 'data-part': name }, children);
  };

/** What says it failed, for each part that did. */
export const failures = (host: ParentNode): string[] =>
  [...host.querySelectorAll('.part-crash p')].map((p) => p.textContent ?? '');
