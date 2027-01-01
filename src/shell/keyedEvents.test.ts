// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../shared/pageKey.ts';
import { AGAIN_MS, KeyedEvents } from './keyedEvents.ts';
import { givePageKey } from './testPage.ts';

const URL = '/__canvas/api/events?tab=t';
let open: ReadableStreamDefaultController<Uint8Array>[] = [];
let refusing = false;
let asked: [string, RequestInit][] = [];
const events: KeyedEvents[] = [];

const say = (text: string) => open.at(-1)?.enqueue(new TextEncoder().encode(text));
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const streams = () => asked.filter(([url]) => url === URL);

beforeEach(() => {
  vi.useFakeTimers();
  givePageKey();
  [open, asked, refusing] = [[], [], false];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    if (refusing) return new Response('{"error":"Not now."}', { status: 403, headers: { [NEEDS_PAGE_KEY]: '1' } });
    if (url !== URL) return Response.json({ key: 'another' });
    return new Response(new ReadableStream({ start: (c) => void open.push(c) }));
  });
});
afterEach(() => {
  for (const e of events.splice(0)) e.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function listening() {
  const stream = new KeyedEvents(URL);
  events.push(stream);
  const heard: unknown[] = [];
  stream.addEventListener('agent', (e) => heard.push(JSON.parse((e as MessageEvent<string>).data)));
  return { stream, heard };
}

it('shows the page’s key in a header and never in the address, and hears what is sent', async () => {
  const { heard } = listening();
  await tick();
  expect(streams()).toHaveLength(1);
  expect((streams()[0][1].headers as Record<string, string>)[PAGE_KEY]).toBe('key');
  say(': connected\n\nevent: agent\ndata: {"te');
  say('xt":"é"}\n\n');
  await tick();
  expect(heard).toEqual([{ text: 'é' }]);
});

it('asks again when the stream ends, as when the canvas is started again', async () => {
  const { heard } = listening();
  await tick();
  open[0].close();
  await tick(AGAIN_MS);
  expect(streams()).toHaveLength(2);
  say('event: agent\ndata: 1\n\n');
  await tick();
  expect(heard).toEqual([1]);
});

it('goes on asking while it is refused, and hears again once it is let in', async () => {
  refusing = true;
  const { heard } = listening();
  await tick(AGAIN_MS * 3);
  expect(heard).toEqual([]);
  refusing = false;
  await tick(AGAIN_MS);
  say('event: agent\ndata: 1\n\n');
  await tick();
  expect(heard).toEqual([1]);
});

it('asks no more once closed', async () => {
  const { stream } = listening();
  await tick();
  stream.close();
  expect(streams()[0][1].signal?.aborted).toBe(true);
  open[0].close();
  await tick(AGAIN_MS * 3);
  expect(streams()).toHaveLength(1);
});
