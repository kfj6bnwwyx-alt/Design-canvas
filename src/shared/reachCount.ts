// What the board asks a page about the component a selected element is in, and what it answers (inspector/reachCount.ts).

import type { InstancesAsk } from './instances.ts';

export interface ReachAsk extends InstancesAsk {
  /** How many tags the project writes for the component: more side by side than that are a list's. */
  written: number;
}

export interface ReachPlace {
  /** The nearest element around the component written in a file that uses it: a guess at where this one is used. */
  usedIn?: string;
  /** How many instances are side by side with this one, itself included. */
  together: number;
}

export interface ReachCounted {
  count: number;
  unsure?: true;
  capped: boolean;
  marked: boolean;
  settled: boolean;
  place?: ReachPlace;
}
