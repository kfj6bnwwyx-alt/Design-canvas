// What the board asks a page to count: the instances of one component, told from the source marks its elements carry
// (SOURCE_ATTRIBUTE). The lines and files are those the server read in the project.

import { isObject, str } from './guards.ts';

export interface InstancesAsk {
  requestId: string;
  /** The component's file, and the lines it is written on. */
  file: string;
  /** What it's called in that file, to ask the page's own build of it by; a count without it goes by the marks. */
  name?: string;
  from: number;
  to: number;
  /** The files that use it. */
  users: string[];
  /** Outline them too. */
  outline: boolean;
}

export const isInstancesAsk = (v: unknown): v is InstancesAsk =>
  isObject(v) &&
  str(v.requestId) &&
  str(v.file) &&
  (v.name === undefined || str(v.name)) &&
  Number.isInteger(v.from) &&
  Number.isInteger(v.to) &&
  Array.isArray(v.users) &&
  v.users.every((u) => str(u)) &&
  typeof v.outline === 'boolean';
