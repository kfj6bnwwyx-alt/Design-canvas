import { isObject } from '../../src/shared/guards.ts';

type Json = Record<string, unknown>;

/** Answers a request the agent makes. Throw to send back an error. */
export type RequestHandler = (method: string, params: Json) => Promise<unknown>;
export type NotificationHandler = (method: string, params: Json) => void;

const METHOD_NOT_FOUND = -32601;

const paramsOf = (message: Json): Json => (isObject(message.params) ? message.params : {});

const errorText = (error: unknown) => {
  if (isObject(error) && typeof error.message === 'string') return error.message;
  return JSON.stringify(error);
};

/** One side of a JSON-RPC conversation, a message to a line: how Codex and Devin talk to whoever started them. */
export class JsonRpcPeer {
  private seq = 0;
  private readonly waiting = new Map<number, { resolve: (v: Json) => void; reject: (e: Error) => void }>();

  constructor(
    private readonly write: (line: string) => void,
    private readonly onRequest: RequestHandler,
    private readonly onNotification: NotificationHandler,
  ) {}

  /** Ask for something, and wait for the answer. */
  call(method: string, params: unknown): Promise<Json> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }

  notify(method: string, params?: unknown): void {
    this.send({ method, ...(params !== undefined && { params }) });
  }

  private send(message: Json) {
    this.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  /** One line from the agent. Anything that isn't a message is ignored: some write logs to the same place. */
  take(line: string): void {
    const message = parseMessage(line);
    if (!message) return;
    if (typeof message.method !== 'string') this.settle(message);
    else if (message.id === undefined) this.onNotification(message.method, paramsOf(message));
    else this.answer(message.id, message.method, paramsOf(message));
  }

  private settle(message: Json) {
    const waiting = typeof message.id === 'number' ? this.waiting.get(message.id) : undefined;
    if (!waiting) return;
    this.waiting.delete(message.id as number);
    if (message.error !== undefined) waiting.reject(new Error(errorText(message.error)));
    else waiting.resolve(isObject(message.result) ? message.result : {});
  }

  private answer(id: unknown, method: string, params: Json) {
    this.onRequest(method, params).then(
      (result) => this.send({ id, result }),
      (err: Error) => this.send({ id, error: { code: METHOD_NOT_FOUND, message: err.message } }),
    );
  }

  /** The other side is gone: nothing still waiting will hear back. */
  closed(why: string): void {
    for (const { reject } of this.waiting.values()) reject(new Error(why));
    this.waiting.clear();
  }
}

function parseMessage(line: string): Json | null {
  try {
    const message: unknown = JSON.parse(line);
    return isObject(message) ? message : null;
  } catch {
    return null;
  }
}
