// Addresses and what a published board may say about them. board.json is public, and a dev server's address, or a
// password in any address, is nobody's business: these take them out of what's written and printed.

import net from 'node:net';

/** `scheme://user:password@`, up to the last `@` before the host. */
const CREDENTIALS = /\b([a-z][\w+.-]*:\/\/)[^/?#\s]*@/gi;
const ADDRESS = /\b[a-z][\w+.-]*:\/\/[^\s'"<>()]+/gi;

/** The text with the user name and password taken out of every address in it. */
export const withoutCredentials = (text: string): string => text.replace(CREDENTIALS, '$1');

/** The text, an error message say, with every address in it taken out. */
export const withoutAddresses = (text: string): string => text.replace(ADDRESS, '(an address)');

const V4_PRIVATE: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
];
const V6_PRIVATE: [string, number][] = [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
];

const privateRanges = new net.BlockList();
for (const [address, prefix] of V4_PRIVATE) privateRanges.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of V6_PRIVATE) privateRanges.addSubnet(address, prefix, 'ipv6');

/** `::ffff:7f00:1` as `127.0.0.1`, the IPv4 address it stands for; null for any other. */
function mappedV4(v6: string): string | null {
  const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v6);
  if (!m) return null;
  const [hi, lo] = [Number.parseInt(m[1], 16), Number.parseInt(m[2], 16)];
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return privateRanges.check(ip, 'ipv4');
  const v4 = mappedV4(ip);
  return v4 ? privateRanges.check(v4, 'ipv4') : privateRanges.check(ip, 'ipv6');
}

/**
 * Whether a URL's host is reached only from the machine or network it's asked from: loopback, `*.localhost`, `*.local`,
 * and the private, shared and link-local ranges. On a published board, every viewer's browser would ask its own.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1')
    .replace(/\.$/, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  return net.isIP(host) !== 0 && privateIp(host);
}
