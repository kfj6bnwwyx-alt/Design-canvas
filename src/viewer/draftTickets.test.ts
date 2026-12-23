// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { ScreenSource } from '../shared/published.ts';
import { DraftTickets } from './draftTickets.ts';

const DRAFT = { kind: 'draft', file: 'drafts/home.html' } as ScreenSource;
const LIVE = { kind: 'live', url: 'https://site.example/' } as ScreenSource;

let tickets: DraftTickets;
let frame: HTMLElement;
beforeEach(() => {
  let n = 0;
  tickets = new DraftTickets(() => `t${++n}`);
  frame = document.createElement('iframe');
});

describe('whose word a draft’s frame gives', () => {
  it('is the draft’s with the ticket its first page was given, and nobody’s without it', () => {
    expect(tickets.hello(frame, DRAFT)).toBe('t1');
    expect(tickets.wordOf(frame, 't1')).toBe('draft');
    expect(tickets.wordOf(frame, undefined)).toBe('forged');
    expect(tickets.wordOf(frame, 't2')).toBe('forged');
  });

  it('is only another page’s once the frame was taken elsewhere, for good', () => {
    tickets.hello(frame, DRAFT);
    expect(tickets.hello(frame, DRAFT)).toBeUndefined();
    expect(tickets.hello(frame, DRAFT)).toBeUndefined();
    expect(tickets.wordOf(frame, 't1')).toBe('other');
  });

  it('is only a page’s for a live screen, one that has said nothing, and no frame', () => {
    expect(tickets.hello(frame, LIVE)).toBeUndefined();
    expect(tickets.wordOf(frame, 't1')).toBe('other');
    expect(tickets.hello(undefined, DRAFT)).toBeUndefined();
    expect(tickets.wordOf(undefined, undefined)).toBe('other');
  });

  it('makes a ticket nobody could guess', () => {
    const made = new DraftTickets();
    const [a, b] = [document.createElement('i'), document.createElement('i')].map((el) => made.hello(el, DRAFT));
    expect(a).toMatch(/^\w+(-\w+){3}$/);
    expect(a).not.toBe(b);
  });
});
