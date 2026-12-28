// A page's markup can stand in for DOM properties by name: a form's field named `children` or `parentElement` is what
// `form.children` then gives, and an `<img name="body">` is `document.body`. What walks a page reads through here.

/** The node's own property of that name, from its prototype, which markup can't reach. A method comes bound. */
export function real<T extends object, K extends keyof T>(node: T, key: K): T[K] {
  for (let proto = Object.getPrototypeOf(node); proto; proto = Object.getPrototypeOf(proto)) {
    const found = Object.getOwnPropertyDescriptor(proto, key);
    if (!found) continue;
    if (found.get) return found.get.call(node);
    return typeof found.value === 'function' ? found.value.bind(node) : found.value;
  }
  return undefined as T[K];
}
