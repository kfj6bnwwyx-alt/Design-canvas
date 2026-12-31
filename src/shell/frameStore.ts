// Something the page in each screen last said, for what shows it. View state only, gone as another page loads there.

export function frameStore<T>() {
  const reads = new Map<string, T>();
  const listeners = new Set<() => void>();
  return {
    of: (frameId: string): T | null => reads.get(frameId) ?? null,
    /** Null as another page loads there. */
    set: (frameId: string, read: T | null): void => {
      if (read) reads.set(frameId, read);
      else if (!reads.delete(frameId)) return;
      for (const heard of listeners) heard();
    },
    subscribe: (heard: () => void) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
  };
}
