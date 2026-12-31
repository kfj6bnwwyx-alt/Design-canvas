import type { AskRequest } from '../../src/shared/claude.ts';
import { quietAsk } from '../privateElement.ts';
import { buildPrompt } from './prompt.ts';

/** Whether a request's words are the person's own, typed to be asked: not a thread's, nor the canvas's for a send or a pick. */
export const isOwnWords = (r: AskRequest | undefined): boolean =>
  !!r && !r.thread && !r.edits && !r.pick && !r.make && !r.using && !r.sheet && !r.component && !r.title;

/** What's kept for requests while they wait, beyond the turn the panel shows. */
export class RunQueue {
  /** Requests that shouldn't be queued twice, by key, while they wait. */
  private readonly queuedOnce = new Map<string, string>();
  /** The key of every request not over yet, to say which it was when it ends. */
  private readonly keys = new Map<string, string>();
  /** Each request not over yet, as it was asked, which is more than the panel shows. */
  private readonly requests = new Map<string, AskRequest>();

  /** `leaveOut`: what the project leaves out of the element a request is about, as it stands when the run starts. */
  constructor(private readonly leaveOut: () => readonly string[] = () => []) {}

  /** The turn waiting with this key, if one is. */
  waiting(once: string): string | undefined {
    return this.queuedOnce.get(once);
  }

  add(id: string, request: AskRequest, once?: string) {
    if (once) {
      this.queuedOnce.set(once, id);
      this.keys.set(id, once);
    }
    this.requests.set(id, request);
  }

  /** Change a request while it waits; one that's over is left as it is. */
  change(id: string, how: (request: AskRequest) => AskRequest) {
    const request = this.requests.get(id);
    if (request) this.requests.set(id, how(request));
  }

  requestFor(id: string): AskRequest | undefined {
    return this.requests.get(id);
  }

  /** What it tells Claude. */
  promptFor(id: string): string | undefined {
    const request = this.requests.get(id);
    return request && buildPrompt(quietAsk(request, this.leaveOut()));
  }

  /** Whether a request with this key waits or runs. */
  has(once: string): boolean {
    return [...this.keys.values()].includes(once);
  }

  keyOf(id: string): string | undefined {
    return this.keys.get(id);
  }

  /** It's running or dropped, so the same request can be queued again. The request stays, in case the run has to start over. */
  started(id: string) {
    for (const [key, queued] of this.queuedOnce) if (queued === id) this.queuedOnce.delete(key);
  }

  /** It's over. Returns its key, if it has one and nothing else is using it. */
  finished(id: string): string | undefined {
    this.started(id);
    this.requests.delete(id);
    const key = this.keys.get(id);
    this.keys.delete(id);
    // Another request with that key is still to come, so it isn't over.
    return key && !this.has(key) ? key : undefined;
  }
}
