import { spend } from '../readBudget.ts';
import { DEFAULT_MAPS, DEFAULT_VARIABLES } from './bootstrapDefaults.ts';
import { evaluate, type Outcome, type Quantity, unread } from './sassExpr.ts';
import { readMap, type SassMap } from './sassMap.ts';
import type { Assignment } from './sassSource.ts';

/**
 * A project's Sass variables over Bootstrap's own: the last setting of a name wins, as Bootstrap's defaults come
 * after what a project sets first. A value is worked out when asked for, never compiled, and what can't be read says
 * which of the project's variables it was in (`blame`).
 */
export class SassScope {
  private readonly last = new Map<string, string>();
  private readonly all = new Map<string, string[]>();

  constructor(list: Assignment[]) {
    for (const { name, value } of list) {
      this.last.set(name, value);
      const said = this.all.get(name);
      if (said) said.push(value);
      else this.all.set(name, [value]);
    }
  }

  /** Whether the project sets the variable itself. */
  isSet(name: string): boolean {
    return this.last.has(name) || this.all.has(name);
  }

  private text(name: string): string | undefined {
    return this.last.get(name) ?? DEFAULT_VARIABLES[name];
  }

  /** A variable as a length. */
  length(name: string, seen: string[] = []): Outcome<Quantity> {
    const text = this.text(name);
    spend(seen.length);
    if (text === undefined || seen.includes(name)) return unread();
    const result = evaluate(text, (other) => this.length(other, [...seen, name]));
    return result.ok || result.blame || !this.isSet(name) ? result : unread(name);
  }

  /** An entry of a map, as a length; `owner` is the map's own name, for what it can't read. */
  entry(text: string, owner: string): Outcome<Quantity> {
    const result = evaluate(text, (name) => this.length(name));
    return result.ok || result.blame ? result : unread(owner);
  }

  /** A variable as a plain `#rrggbb`. */
  colorOf(name: string, seen: string[] = []): Outcome<string> {
    const text = this.text(name);
    spend(seen.length);
    if (text === undefined || seen.includes(name)) return unread();
    const result = this.colorText(text, [...seen, name]);
    return result.ok || result.blame || !this.isSet(name) ? result : unread(name);
  }

  private colorText(text: string, seen: string[]): Outcome<string> {
    const t = text.trim();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t);
    if (hex) return { ok: true, value: expandHex(hex[1]) };
    const name = /^\$([\w-]+)$/.exec(t)?.[1];
    return name === undefined ? unread() : this.colorOf(name, seen);
  }

  /** An entry of a map, as a colour; `owner` is the map's own name, for what it can't read. */
  colorEntry(text: string, owner: string): Outcome<string> {
    const result = this.colorText(text, []);
    return result.ok || result.blame ? result : unread(owner);
  }

  /** A map by name: its default if Bootstrap has one, then each of the project's settings in turn. Null when one can't be read. */
  map(name: string, seen: string[] = []): SassMap | null {
    spend(seen.length + 1);
    if (seen.includes(name)) return null;
    const first = DEFAULT_MAPS[name];
    let current: SassMap | null = first === undefined ? null : readMap(first, () => null);
    for (const text of this.all.get(name) ?? []) {
      const before = current;
      current = readMap(text, (other) => (other === name ? before : this.map(other, [...seen, name])));
      if (!current) return null;
    }
    return current;
  }
}

function expandHex(digits: string): string {
  const full = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits;
  return `#${full.toLowerCase()}`;
}
