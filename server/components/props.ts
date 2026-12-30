// The props read of one component, and how what several types say of the same one is put together.

import { MAX_COMPONENT_NAME, type PartKind } from '../../src/shared/components.ts';

export interface Declared {
  name: string;
  kind: PartKind;
  values?: string[];
  fallback?: string;
  /** Of another kind, and what it is given may be put on the page: an element, or what makes one. */
  mayHold?: true;
}

const MAX_PROPS = 100;

/** Props whose names say that nothing they are given shows as something in the component. */
const HOLDS_NOTHING =
  /^(className|class|style|id|key|ref|name|value|href|src|alt|type|role|title)$|^on[A-Z]|^(aria|data)-/;

/** The props read so far, in the order met. */
export class Props {
  private readonly found = new Map<string, Declared>();
  /** There were more than are kept. */
  more = false;

  /** One met again keeps what was said of it first. */
  add(prop: Declared): void {
    const { mayHold, ...said } = prop;
    const name = prop.name.slice(0, MAX_COMPONENT_NAME);
    const had = this.found.get(name);
    if (!had && this.found.size >= MAX_PROPS) this.more = true;
    else
      this.found.set(name, {
        ...said,
        ...(mayHold && !HOLDS_NOTHING.test(name) && { mayHold }),
        ...had,
        name,
      });
  }

  has(name: string): boolean {
    return this.found.has(name);
  }

  get(name: string): Declared | undefined {
    return this.found.get(name);
  }

  set(name: string, patch: Partial<Declared>): void {
    const had = this.found.get(name);
    if (had) this.found.set(name, { ...had, ...patch });
  }

  /** Say another kind of one, with nothing left of what was said before but its default. */
  retype(name: string, { kind, values, fallback }: Omit<Declared, 'name'>): void {
    const had = this.found.get(name);
    const start = fallback ?? had?.fallback;
    if (had)
      this.found.set(name, { name, kind, ...(values && { values }), ...(start !== undefined && { fallback: start }) });
  }

  list(): Declared[] {
    return [...this.found.values()];
  }
}

const isSame = (a: Declared, b: Declared): boolean =>
  a.kind === b.kind && a.values?.join('\n') === b.values?.join('\n');

/** Put what several types say into one. A prop they don't agree on is of no kind that can be told: false for that. */
export function merged(all: Props[], out: Props): boolean {
  let agreed = true;
  for (const props of all) {
    if (props.more) out.more = true;
    for (const prop of props.list()) {
      const had = out.get(prop.name);
      if (!had) out.add(prop);
      else if (!isSame(had, prop)) {
        out.retype(prop.name, { kind: 'other' });
        out.set(prop.name, { mayHold: true });
        agreed = false;
      } else if (prop.mayHold) out.set(prop.name, { mayHold: true });
    }
  }
  return agreed;
}
