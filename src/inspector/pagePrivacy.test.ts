import { describe, expect, it } from 'vitest';
import { metaContent, secretName, stateBlob } from './pagePrivacy.ts';

describe('secretName', () => {
  it('finds a secret inside a name run together, as HTML lowercases it', () => {
    for (const name of [
      'data-accesstoken',
      'data-accessToken',
      'data-sessionid',
      'data-csrftoken',
      'x-csrftoken',
      'data-jwt',
      'data-id-jwt',
      'data-private-key',
      'data-privatekey',
      'data-api-key',
      'data-apikey',
      'data-refreshtoken',
      'data-client-secret',
      'data-auth',
      'data-auth-token',
      'data-session-id',
      'data-session',
      'data-password',
      'data-passwd',
      'data-nonce',
      'data-xsrf',
      'data-email',
      'data-user-email',
      'data-bearer',
      'data-access-key',
      'data-signature',
      'data-sid',
      'data-password-hash',
    ])
      expect(secretName(name), name).toBe(true);
  });

  it('keeps auth and session whole words, so ordinary names stay', () => {
    for (const name of [
      'data-author',
      'data-authority',
      'data-sessions',
      'data-footprint',
      'data-kind',
      'data-page-size',
    ])
      expect(secretName(name), name).toBe(false);
  });
});

describe('stateBlob', () => {
  it("is a framework's page state written into an attribute, not something shown", () => {
    expect(stateBlob('data-page', '{"component":"Shop","props":{"user":{"email":"a@b.c"}}}')).toBe(true);
    expect(stateBlob('data-state', `{"a":"${'x'.repeat(2000)}"}`)).toBe(true);
    expect(stateBlob('data-state', '{"open":true}')).toBe(false);
    expect(stateBlob('class', 'card')).toBe(false);
  });
});

describe('metaContent', () => {
  it('takes the query off an address, whole or from the root, and leaves other text alone', () => {
    expect(metaContent('https://cdn.example.com/a.png?sig=1#x')).toBe('https://cdn.example.com/a.png');
    expect(metaContent('/red.png?sig=QUERYSECRET')).toBe('/red.png');
    expect(metaContent('width=device-width, initial-scale=1')).toBe('width=device-width, initial-scale=1');
    expect(metaContent('What? Who?')).toBe('What? Who?');
  });
});
