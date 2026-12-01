import { describe, expect, it } from 'vitest';
import { refusesFrame } from './framing.ts';

const answer = (headers: Record<string, string>) => new Headers(headers);

describe('refusesFrame', () => {
  it('takes any X-Frame-Options as no', () => {
    expect(refusesFrame(answer({ 'x-frame-options': 'SAMEORIGIN' }))).toBe(true);
    expect(refusesFrame(answer({ 'x-frame-options': 'DENY' }))).toBe(true);
  });

  it('takes a frame-ancestors that isn’t * as no, in any of several policies', () => {
    expect(refusesFrame(answer({ 'content-security-policy': "frame-ancestors 'self'" }))).toBe(true);
    expect(refusesFrame(answer({ 'content-security-policy': "default-src 'self', frame-ancestors 'none'" }))).toBe(
      true,
    );
    expect(refusesFrame(answer({ 'content-security-policy': "default-src 'self'; frame-ancestors *" }))).toBe(false);
  });

  it('lets a page with neither be framed', () => {
    expect(refusesFrame(answer({ 'content-security-policy': "default-src 'self'" }))).toBe(false);
    expect(refusesFrame(answer({}))).toBe(false);
  });
});
