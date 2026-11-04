import type http from 'node:http';

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** Server-sent events to every open shell (one per browser tab). */
export class EventStream {
  private readonly clients = new Set<http.ServerResponse>();
  private snapshot: () => Record<string, unknown> = () => ({});

  /**
   * What a shell gets on connecting, by event. A shell that reconnects has missed whatever happened meanwhile, the
   * canvas restarting included, so it's told how things stand rather than left showing a run that's over.
   */
  onConnect(snapshot: () => Record<string, unknown>): void {
    this.snapshot = snapshot;
  }

  subscribe(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    for (const [event, data] of Object.entries(this.snapshot())) res.write(frame(event, data));
    this.clients.add(res);
    req.on('close', () => this.clients.delete(res));
  }

  /** Open shells listening. */
  get listeners(): number {
    return this.clients.size;
  }

  send(event: string, data: unknown): void {
    const text = frame(event, data);
    for (const res of this.clients) res.write(text);
  }
}
