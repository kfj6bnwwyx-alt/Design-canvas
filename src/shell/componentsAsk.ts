// Asking the server for the project's components, and for what one is made of.

import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import type {
  ComponentDetail,
  ComponentList,
  ComponentNames,
  Contents,
  MadeBy,
  SlotRow,
} from '../shared/components.ts';
import { isObject, str } from '../shared/guards.ts';
import { isPath } from '../shared/paths.ts';
import { acting } from './pageKey.ts';

async function post(name: string, body: object, ask: typeof acting): Promise<Response | null> {
  try {
    return await ask(`/__canvas/api/components/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

const isList = (v: unknown): v is ComponentList => isObject(v) && Array.isArray(v.components);

const isDetail = (v: unknown): v is ComponentDetail =>
  isObject(v) && str(v.id) && str(v.name) && str(v.file) && [v.parts, v.tokens, v.usedIn].every(Array.isArray);

async function answer<T>(res: Response | null, is: (v: unknown) => v is T): Promise<T | null> {
  const said: unknown = res?.ok ? await res.json().catch(() => null) : null;
  return is(said) ? said : null;
}

/** The list, or null when the server couldn't say. */
export const askComponents = async (ask: typeof acting = acting): Promise<ComponentList | null> =>
  answer(await post('list', {}, ask), isList);

/** What one is made of; `gone` when the project has no such component now, null when the server couldn't say. */
export async function askComponent(id: string, ask: typeof acting = acting): Promise<ComponentDetail | 'gone' | null> {
  const res = await post('one', { id }, ask);
  return res?.status === 404 ? 'gone' : answer(res, isDetail);
}

const isRows = (v: unknown): v is SlotRow[] =>
  Array.isArray(v) && v.every((r) => isObject(r) && str(r.name) && Array.isArray(r.usual));

/** What the slots of one instance hold, or null when the server couldn't say. */
export const askSlots = async (
  id: string,
  contents: Contents,
  ask: typeof acting = acting,
): Promise<SlotRow[] | null> => answer(await post('slots', { id, contents }, ask), isRows);

const isNames = (v: unknown): v is ComponentNames =>
  isObject(v) && Array.isArray(v.names) && v.names.every((name) => str(name)) && typeof v.complete === 'boolean';

/** What a new component can't be called, or null when the server couldn't say. */
export const askNames = async (ask: typeof acting = acting): Promise<ComponentNames | null> =>
  answer(await post('names', {}, ask), isNames);

const isMadeBy = (v: unknown): v is MadeBy => isObject(v) && str(v.id) && str(v.name);

/** The component an element is the whole of, null for none, and `unsure` when the server couldn't say. */
export const askMadeBy = async (
  el: { classes: string; tag: string; source: string; around?: string },
  ask: typeof acting = acting,
): Promise<MadeBy | null | 'unsure'> => {
  const { classes, tag, source, around } = el;
  const res = await post('made', { classes, html: `<${tag}>`, text: '', source, around }, ask);
  return res?.status === 404 ? null : ((await answer(res, isMadeBy)) ?? 'unsure');
};

const isWhy = (v: unknown): v is string | null => v === null || str(v);

const isSheetCan = (v: unknown): v is SheetCan =>
  isObject(v) && ['stories', 'page', 'none'].includes(v.way as string) && isWhy(v.why);

/** How a component sheet can be shown here, or null when the server couldn't say. */
export const askSheetWay = async (ask: typeof acting = acting): Promise<SheetCan | null> =>
  answer(await post('sheet-way', {}, ask), isSheetCan);

const isSheetPlan = (v: unknown): v is SheetPlan =>
  isObject(v) &&
  str(v.title) &&
  isPath(v.path) &&
  Array.isArray(v.names) &&
  v.names.every((name) => str(name)) &&
  [v.cells, v.left, v.missing, v.out].every(Number.isInteger) &&
  typeof v.paged === 'boolean' &&
  typeof v.newFolder === 'boolean' &&
  isWhy(v.broken) &&
  isWhy(v.why);

/** What a sheet of one component would have, or with null one of each; null when there's no such one or no saying. */
export const askSheet = async (id: string | null, ask: typeof acting = acting): Promise<SheetPlan | null> =>
  answer(await post('sheet', { id }, ask), isSheetPlan);
