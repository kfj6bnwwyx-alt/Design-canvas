import { DEFAULT, EFFORTS, type Effort, MODELS, type Model } from '../shared/runChoice.ts';
import { nextRow } from './menuNav.ts';

// What the model, effort and agent menu says and how its keys move, apart from drawing it (RunPicker.tsx).

const MODEL_NAMES: Record<Model, string> = { fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };
const EFFORT_NAMES: Record<Effort, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

export interface Row {
  value: string;
  name: string;
}

const DEFAULT_ROW: Row = { value: DEFAULT, name: 'Default' };

export const MODEL_ROWS: Row[] = [DEFAULT_ROW, ...MODELS.map((m) => ({ value: m, name: MODEL_NAMES[m] }))];
export const EFFORT_ROWS: Row[] = [DEFAULT_ROW, ...EFFORTS.map((e) => ({ value: e, name: EFFORT_NAMES[e] }))];

export const nameOf = (rows: Row[], value: string): string => rows.find((r) => r.value === value)?.name ?? value;

interface Agent {
  id: string;
  name: string;
}

interface Choice {
  model: string;
  effort: string;
}

/** What the button reads: Claude's model and effort, or the name of the agent that has no such choice here. */
export function pickerLabel(agent: Agent, { model, effort }: Choice): string {
  if (agent.id !== 'claude') return agent.name;
  // "Default" alone wouldn't say default what. The rows are all models, and stay "Default".
  const name = model === DEFAULT ? 'Default model' : nameOf(MODEL_ROWS, model);
  return effort === DEFAULT ? name : `${name} · ${nameOf(EFFORT_ROWS, effort)}`;
}

export const pickerName = (agent: Agent, choice: Choice): string =>
  `${agent.id === 'claude' ? 'Model and effort' : 'Agent'}: ${pickerLabel(agent, choice)}`;

/** The part of the menu that has the focus. */
export type Zone = 'rail' | 'rows' | 'efforts';

export interface Where {
  zone: Zone;
  /** The focused item's place among the `count` in its zone; -1 for none of them. */
  index: number;
  count: number;
  /** Whether Tab has somewhere else in the menu to go: rows from the rail, or a rail that takes the focus. */
  across: boolean;
}

/** `across` is between the rail and the list; `leave` closes the menu and lets Tab go on. */
export type KeyAct = { to: number } | 'efforts' | 'back' | 'across' | 'leave';

/** What a key does in the menu; null to leave it to the focused button (Enter and Space press it). */
export function menuKey(key: string, { zone, index, count, across }: Where): KeyAct | null {
  if (key === 'Tab') return across ? 'across' : 'leave';
  if (key === 'ArrowRight') return zone === 'rows' ? 'efforts' : null;
  if (key === 'ArrowLeft') return zone === 'efforts' ? 'back' : null;
  const to = nextRow(count, index, key);
  return to === null ? null : { to };
}
