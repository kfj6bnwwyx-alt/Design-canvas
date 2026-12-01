import { describe, expect, it } from 'vitest';
import { isPrivateHost, withoutAddresses, withoutCredentials } from './addresses.ts';

describe('withoutCredentials', () => {
  it('takes a user name and password out of every address in the text', () => {
    expect(withoutCredentials('http://ana:s3cret@localhost:5173/a')).toBe('http://localhost:5173/a');
    expect(withoutCredentials('at https://u@x.example/ and http://a:b@c@y.example/z')).toBe(
      'at https://x.example/ and http://y.example/z',
    );
    expect(withoutCredentials('ftp://a:secret@x')).toBe('ftp://x');
    expect(withoutCredentials('mail ana@example.com')).toBe('mail ana@example.com');
  });
});

describe('withoutAddresses', () => {
  it('takes every address out of a message', () => {
    expect(withoutAddresses('page.goto: net::ERR_CONNECTION_REFUSED at http://a:b@localhost:5173/x?y=1')).toBe(
      'page.goto: net::ERR_CONNECTION_REFUSED at (an address)',
    );
  });
});

describe('isPrivateHost', () => {
  it.each([
    'localhost',
    'LOCALHOST.',
    'app.localhost',
    'printer.local',
    '127.0.0.1',
    '127.8.9.10',
    '0.0.0.0',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.2',
    '169.254.169.254',
    '100.64.0.1',
    '[::1]',
    '[::]',
    '[fd00::1]',
    '[fe80::1]',
    '[::ffff:7f00:1]',
    '[::ffff:c0a8:101]',
  ])('takes %s for a host only your own machine or network reaches', (host) => {
    expect(isPrivateHost(new URL(`http://${host}/`).hostname)).toBe(true);
  });

  it.each(['example.com', 'me.github.io', '8.8.8.8', '172.32.0.1', '[2606:4700::1]', '[::ffff:808:808]'])(
    'takes %s for a public one',
    (host) => {
      expect(isPrivateHost(new URL(`http://${host}/`).hostname)).toBe(false);
    },
  );

  it('reads the forms of an address a browser reads', () => {
    expect(isPrivateHost(new URL('http://0x7f000001/').hostname)).toBe(true);
    expect(isPrivateHost(new URL('http://127.1/').hostname)).toBe(true);
  });
});
