import { EventEmitter } from 'node:events';
import type http from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { EventStream } from './events.ts';

const client = () => {
  const res = { writeHead: vi.fn(), write: vi.fn() };
  return {
    req: new EventEmitter() as http.IncomingMessage,
    res: res as unknown as http.ServerResponse,
    write: res.write,
  };
};

describe('EventStream', () => {
  it('tells a shell how things stand when it connects, a reconnect included', () => {
    const events = new EventStream();
    events.onConnect(() => ({ claude: { turns: [] } }));
    const { req, res, write } = client();
    events.subscribe(req, res);
    expect(write).toHaveBeenCalledWith('event: claude\ndata: {"turns":[]}\n\n');
  });

  it('sends later events to everyone connected, until they leave', () => {
    const events = new EventStream();
    const { req, res, write } = client();
    events.subscribe(req, res);
    events.send('edits', []);
    expect(write).toHaveBeenLastCalledWith('event: edits\ndata: []\n\n');
    req.emit('close');
    expect(events.listeners).toBe(0);
  });
});
