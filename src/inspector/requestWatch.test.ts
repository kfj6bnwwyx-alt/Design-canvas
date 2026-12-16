import { describe, expect, it } from 'vitest';
import { addressKey, judge, ownAddress, type RequestEntry, RequestWatch } from './requestWatch.ts';

const ORIGIN = 'http://localhost:5173';
const entry = (e: Partial<RequestEntry>): RequestEntry => ({
  name: `${ORIGIN}/api/items`,
  initiatorType: 'fetch',
  responseStatus: 200,
  duration: 20,
  endedAt: 1000,
  ...e,
});

describe('which addresses count', () => {
  it('are the same origin and those on this machine, not another site', () => {
    expect(ownAddress(`${ORIGIN}/a`, ORIGIN)).toBe(true);
    expect(ownAddress('http://localhost:3001/api', ORIGIN)).toBe(true);
    expect(ownAddress('http://127.0.0.1:8000/api', ORIGIN)).toBe(true);
    expect(ownAddress('http://api.localhost:8000/x', ORIGIN)).toBe(true);
    expect(ownAddress('https://www.google-analytics.com/collect', ORIGIN)).toBe(false);
    expect(ownAddress('https://api.example.com/x', 'https://app.example.com')).toBe(false);
    expect(ownAddress('https://app.example.com/x', 'https://app.example.com')).toBe(true);
    expect(ownAddress('data:text/plain,hi', ORIGIN)).toBe(false);
  });

  it('are held without their query', () => {
    expect(addressKey(`${ORIGIN}/api/items?page=2#x`)).toBe(`${ORIGIN}/api/items`);
  });
});

describe('judge', () => {
  it('fails a server error and a network error, and answers anything else', () => {
    expect(judge(entry({ responseStatus: 503 }), ORIGIN)).toBe('failed');
    expect(judge(entry({ responseStatus: 0, duration: 3 }), ORIGIN)).toBe('failed');
    expect(judge(entry({ responseStatus: 200 }), ORIGIN)).toBe('answered');
    expect(judge(entry({ responseStatus: 404 }), ORIGIN)).toBe('answered');
  });

  it('says nothing of a request cut short after a long time, one with no status, an image or another site', () => {
    expect(judge(entry({ responseStatus: 0, duration: 5000 }), ORIGIN)).toBeNull();
    expect(judge(entry({ responseStatus: undefined }), ORIGIN)).toBeNull();
    expect(judge(entry({ initiatorType: 'img', responseStatus: 500 }), ORIGIN)).toBeNull();
    expect(judge(entry({ name: 'https://stats.example.com/b', responseStatus: 500 }), ORIGIN)).toBeNull();
    expect(judge(entry({ initiatorType: 'xmlhttprequest', responseStatus: 500 }), ORIGIN)).toBe('failed');
  });
});

describe('RequestWatch', () => {
  it('is failing from a failure until the same address is answered, whatever its query', () => {
    const w = new RequestWatch(ORIGIN);
    expect(w.failing()).toBe(false);
    w.note(entry({ name: `${ORIGIN}/api/items?page=1`, responseStatus: 500 }));
    w.note(entry({ name: `${ORIGIN}/api/other`, responseStatus: 200 }));
    expect(w.failing()).toBe(true);
    w.note(entry({ name: `${ORIGIN}/api/items?page=2`, responseStatus: 200, endedAt: 2000 }));
    expect(w.failing()).toBe(false);
  });

  it('is not failing for a beacon to another site', () => {
    const w = new RequestWatch(ORIGIN);
    w.note(entry({ name: 'https://stats.example.com/collect', responseStatus: 0, duration: 4 }));
    expect(w.failing()).toBe(false);
  });

  it('has recovered once requests since a time were answered and none is still failed', () => {
    const w = new RequestWatch(ORIGIN);
    w.note(entry({ responseStatus: 0, duration: 2, endedAt: 1000 }));
    expect(w.madeSince(1500)).toBe(false);
    expect(w.recoveredSince(1500)).toBe(false);
    w.note(entry({ responseStatus: 200, endedAt: 2000 }));
    expect(w.madeSince(1500)).toBe(true);
    expect(w.recoveredSince(1500)).toBe(true);
    expect(w.failing()).toBe(false);
    w.note(entry({ name: `${ORIGIN}/api/other`, responseStatus: 500, endedAt: 2500 }));
    expect(w.recoveredSince(1500)).toBe(false);
  });
});
