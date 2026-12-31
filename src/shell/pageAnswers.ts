// Questions to a screen's page that it answers by their id, and what comes of one it doesn't. Each kind of question
// has one of these, for the page.

/** A page that never answers (it was reloading, or rests) counts as saying nothing. */
const TIMEOUT = 1500;

export class PageAnswers<Answer extends { requestId: string }> {
  private readonly waiting = new Map<string, (msg: Answer | null) => void>();
  private n = 0;

  constructor(private readonly prefix: string) {}

  /** `within`: how long the page has, in ms, for a question that takes it longer. */
  ask(send: (requestId: string) => void, within = TIMEOUT): Promise<Answer | null> {
    const requestId = `${this.prefix}${++this.n}`;
    return new Promise((resolve) => {
      const done = (answer: Answer | null) => {
        clearTimeout(timer);
        this.waiting.delete(requestId);
        resolve(answer);
      };
      const timer = setTimeout(() => done(null), within);
      this.waiting.set(requestId, done);
      send(requestId);
    });
  }

  answered(msg: Answer): void {
    this.waiting.get(msg.requestId)?.(msg);
  }
}
