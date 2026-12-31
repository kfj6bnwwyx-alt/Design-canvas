import { expect, it } from 'vitest';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';
import type { CaptureOptions, ScreenBrowser, Size } from '../screenshot.ts';
import { captureAll, keptElements } from './capture.ts';

it('takes each picture in the one browser, and keeps going past one that fails', async () => {
  const asked: string[] = [];
  const browser: ScreenBrowser = {
    async capture(url, _size, options) {
      asked.push(url);
      if (url.endsWith('/down')) throw new Error('net::ERR_CONNECTION_REFUSED at /down\nCall log: …');
      return { png: Buffer.from('png'), found: (options?.find ?? []).map(() => ({ x: 1, y: 2, width: 3, height: 4 })) };
    },
    close: async () => {},
  };
  const size = { width: 100, height: 100 };
  const device = size;
  const results = await captureAll(
    browser,
    [
      { screen: 'f_a', url: 'http://localhost:1/down', device, size, find: [] },
      { screen: 'f_b', url: 'http://localhost:1/', device, size, find: [{ thread: 't_a', selector: 'h1' }] },
    ],
    { now: () => 'now' },
  );
  expect(asked).toEqual(['http://localhost:1/down', 'http://localhost:1/']);
  expect(results.get('f_a')).toEqual({ ok: false, why: 'net::ERR_CONNECTION_REFUSED at /down' });
  expect(results.get('f_b')).toEqual({
    ok: true,
    png: Buffer.from('png'),
    capturedAt: 'now',
    found: { t_a: { x: 1, y: 2, width: 3, height: 4 } },
    hidden: [],
    covered: 0,
    fields: 0,
  });
});

const element = (id: string) => ({
  id,
  tag: 'button',
  selector: 'main > button',
  classes: 'cta',
  text: 'Buy',
  html: '<button class="cta">Buy</button>',
  page: '/',
  styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, '0px'])),
  display: 'block',
  rect: { x: 10, y: 20, width: 80, height: 40 },
  ancestors: ['body', 'main'],
  overridden: [],
  similar: 1,
});

it('lays the page out in the device’s window, takes the screen’s size, and records its elements', async () => {
  const asked: { viewport: Size; options?: CaptureOptions }[] = [];
  const browser: ScreenBrowser = {
    async capture(_url, viewport, options) {
      asked.push({ viewport, options });
      return {
        png: Buffer.from('png'),
        found: [],
        elements: { elements: [element('e1'), { id: 'e2' }, element('e1')], omitted: 3 },
      };
    },
    close: async () => {},
  };
  const job = { screen: 'f_a', url: 'http://x/', device: { width: 390, height: 844 }, find: [] };
  const results = await captureAll(browser, [{ ...job, size: { width: 390, height: 2000 } }], {
    collect: 'bundle',
    now: () => 'now',
  });
  expect(asked).toEqual([
    {
      viewport: { width: 390, height: 844 },
      options: { clip: { width: 390, height: 2000 }, find: [], collect: 'bundle', fields: 'all' },
    },
  ]);
  const result = results.get('f_a');
  expect(result?.ok && result.elements?.map((e) => e.id)).toEqual(['e1']);
  expect(result?.ok && result.omitted).toBe(3);
});

it('takes the picture all the same when its elements can’t be read', async () => {
  const browser: ScreenBrowser = {
    capture: async () => ({ png: Buffer.from('png'), found: [], elements: 'not a list' }),
    close: async () => {},
  };
  const job = { screen: 'f_a', url: 'http://x/', device: { width: 1, height: 1 }, size: { width: 1, height: 1 } };
  const results = await captureAll(browser, [{ ...job, find: [] }], { collect: 'bundle' });
  expect(results.get('f_a')).toMatchObject({ ok: true });
  expect(results.get('f_a')).not.toHaveProperty('elements');
  expect(keptElements({ elements: [] })).toEqual({});
  expect(keptElements(undefined)).toEqual({});
});

it('takes no picture of a page that answers with an error', async () => {
  const browser: ScreenBrowser = {
    capture: async () => ({ png: Buffer.from('png'), found: [], status: 404 }),
    close: async () => {},
  };
  const size = { width: 100, height: 100 };
  const results = await captureAll(browser, [
    { screen: 'f_a', url: 'http://localhost:1/gone', device: size, size, find: [] },
  ]);
  expect(results.get('f_a')).toEqual({ ok: false, why: 'the page answered 404' });
});
