/** What's kept for requests while they wait, beyond the turn the panel shows. */
export class RunQueue {
  /** Requests that shouldn't be queued twice, by key, while they wait. */
  private readonly queuedOnce = new Map<string, string>();
  /** The key of every request not over yet, to say which it was when it ends. */
  private readonly keys = new Map<string, string>();
  /** What each waiting request tells Claude, which is more than the panel shows. */
  private readonly prompts = new Map<string, string>();

  isQueued(once: string): boolean {
    return this.queuedOnce.has(once);
  }

  add(id: string, prompt: string, once?: string) {
    if (once) {
      this.queuedOnce.set(once, id);
      this.keys.set(id, once);
    }
    this.prompts.set(id, prompt);
  }

  promptFor(id: string): string | undefined {
    return this.prompts.get(id);
  }

  keyOf(id: string): string | undefined {
    return this.keys.get(id);
  }

  /** It's running, so the same request can be queued again. Its prompt stays, in case the run has to start over. */
  started(id: string) {
    for (const [key, queued] of this.queuedOnce) if (queued === id) this.queuedOnce.delete(key);
  }

  /** It's over. Returns its key, if it has one and nothing else is using it. */
  finished(id: string): string | undefined {
    this.prompts.delete(id);
    const key = this.keys.get(id);
    this.keys.delete(id);
    // Another request with that key is still to come, so it isn't over.
    return key && ![...this.keys.values()].includes(key) ? key : undefined;
  }

  /** Everything's dropped. Returns their keys. */
  clear(): string[] {
    const keys = [...new Set(this.keys.values())];
    this.queuedOnce.clear();
    this.prompts.clear();
    this.keys.clear();
    return keys;
  }
}
