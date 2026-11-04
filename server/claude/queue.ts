/** What's kept for requests while they wait, beyond the turn the panel shows. */
export class RunQueue {
  /** Requests that shouldn't be queued twice, by key, while they wait. */
  private readonly queuedOnce = new Map<string, string>();
  /** What each waiting request tells Claude, which is more than the panel shows. */
  private readonly prompts = new Map<string, string>();

  isQueued(once: string): boolean {
    return this.queuedOnce.has(once);
  }

  add(id: string, prompt: string, once?: string) {
    if (once) this.queuedOnce.set(once, id);
    this.prompts.set(id, prompt);
  }

  promptFor(id: string): string | undefined {
    return this.prompts.get(id);
  }

  /** It's running, so the same request can be queued again. Its prompt stays, in case the run has to start over. */
  started(id: string) {
    for (const [key, queued] of this.queuedOnce) if (queued === id) this.queuedOnce.delete(key);
  }

  finished(id: string) {
    this.prompts.delete(id);
  }

  clear() {
    this.queuedOnce.clear();
    this.prompts.clear();
  }
}
