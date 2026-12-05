// What the frame hold (frameHold.ts, frameWrap.ts) uses from the page's own realm, taken once when the early script
// loads, before any of the page's scripts run. Looked up later, any of it could have been replaced by then: a page that
// swaps `Function.prototype.call`, `Map.prototype.get` or `Math.trunc` (a polyfill, a test harness, a mistake) would
// otherwise stop every frame it asks for, or keep a loop held for good. Only these captures are used once it's running.

const { apply } = Reflect;
const { defineProperty } = Object;
const NativeMap = Map;
const NativeSet = Set;
const mapProto = Map.prototype;
const mapGet = mapProto.get;
const mapSet = mapProto.set;
const mapDelete = mapProto.delete;
const mapForEach = mapProto.forEach;
const mapKeys = mapProto.keys;
const mapSize = Object.getOwnPropertyDescriptor(mapProto, 'size')?.get as () => number;
const keysNext = Object.getPrototypeOf(new Map().keys()).next as () => IteratorResult<unknown>;
const setAdd = Set.prototype.add;
const setDelete = Set.prototype.delete;
const setHas = Set.prototype.has;
const toNumber = Number;
const { trunc } = Math;
const finite = Number.isFinite;

/** `fn` called with `self` and `args`, as `Reflect.apply` was when the page loaded. */
export function callWith<T>(fn: (...args: never[]) => T, self: unknown, args: unknown[]): T {
  return apply(fn as (...args: unknown[]) => T, self, args);
}

/** The browser's `Proxy`, as it was when the page loaded. */
export const NativeProxy = Proxy;

/** A proxy handler with nothing behind it, so a trap a page puts on `Object.prototype` isn't one of its traps. */
export function bareHandler<T extends object>(handler: ProxyHandler<T>): ProxyHandler<T> {
  const bare = Object.create(null) as ProxyHandler<T>;
  for (const key of Object.keys(handler) as (keyof ProxyHandler<T>)[]) {
    defineProperty(bare, key, { value: handler[key], enumerable: true });
  }
  return bare;
}

/** What `Number` makes of a value, or null where it throws (a symbol). Valued objects are read as the browser would. */
export function numberOf(value: unknown): number | null {
  try {
    return callWith(toNumber, undefined, [value]);
  } catch {
    return null;
  }
}

export { finite, trunc };

/** A `Map` reached only through its methods as they were when the page loaded. */
export class SafeMap<K, V> {
  private readonly map = new NativeMap<K, V>();

  get(key: K): V | undefined {
    return callWith(mapGet, this.map, [key]) as V | undefined;
  }

  set(key: K, value: V): void {
    callWith(mapSet, this.map, [key, value]);
  }

  delete(key: K): boolean {
    return callWith(mapDelete, this.map, [key]);
  }

  get size(): number {
    return callWith(mapSize, this.map, []);
  }

  /** Each entry in order, including any added meanwhile, as `Map.prototype.forEach` visits them. */
  forEach(fn: (value: V, key: K) => void): void {
    callWith(mapForEach, this.map, [(value: V, key: K) => fn(value, key)]);
  }

  /** The oldest key, if any. (Not as a pair: taking one apart would go through the page's array iterator.) */
  firstKey(): K | undefined {
    const step = callWith(keysNext, callWith(mapKeys, this.map, []), []);
    return step.done ? undefined : (step.value as K);
  }
}

/** A `Set` reached only through its methods as they were when the page loaded. */
export class SafeSet<T> {
  private readonly set = new NativeSet<T>();

  add(value: T): void {
    callWith(setAdd, this.set, [value]);
  }

  delete(value: T): void {
    callWith(setDelete, this.set, [value]);
  }

  has(value: T): boolean {
    return callWith(setHas, this.set, [value]);
  }
}
