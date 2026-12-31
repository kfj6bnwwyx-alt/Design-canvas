// What a run may reach on the network. Claude Code's sandbox sends every connection of a command's to a filter that goes
// by its settings first and then asks, naming only the host; a yes to a host is for every port of it and every command
// until the run ends. So a yes for this machine would reach the canvas too, where the routes that answer for the person
// are, and its ports are closed by the settings, which go before any yes.

import type { ClosedPorts } from '../canvas/ownPorts.ts';

type Input = Record<string, unknown>;

/** Claude Code's name for a command of a run's wanting to connect somewhere. */
export const NETWORK_TOOL = 'SandboxNetworkAccess';

/** What a run is told when it's the canvas it wants to reach. */
export const CANVAS_CLOSED =
  "That is the canvas's own address, which a run can't reach. Use the canvas's tools; the app itself is at its dev server's address.";

/**
 * The canvas's ports as the sandbox's `deniedDomains`: the port at any host, so by whichever name or number this machine
 * is reached (`127.1`, `[::1]`, `0.0.0.0`, `localhost.`, a domain that leads here), and after any redirect, since each
 * connection is looked at by itself. The app's own dev server has another port, and stays a yes away.
 */
export const closedInSandbox = (ports: ClosedPorts): string[] => ports.filter((port) => port > 0).map((p) => `*:${p}`);

/** A host as a browser would take it, so that one address has one spelling; null for what is no address. */
function urlOf(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

const hostName = (host: string): string => {
  const bare = host.includes(':') && !host.startsWith('[') && host.split(':').length > 2 ? `[${host}]` : host;
  return (urlOf(`http://${bare}/`)?.hostname ?? host).replace(/\.$/, '').toLowerCase();
};

const THIS_MACHINE =
  /^(?:localhost|.*\.localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::\]|\[::1\]|\[::ffff:7f[0-9a-f]{2}:[0-9a-f]+\]|\[::ffff:0:0\])$/;

/** Whether a host is this machine by any of the names and numbers that always mean it. */
export const isLocalHost = (host: string): boolean => THIS_MACHINE.test(hostName(host));

const portOf = ({ port, protocol }: URL): number => Number(port) || (protocol === 'https:' ? 443 : 80);

/**
 * Whether a request names one of the canvas's ports, whatever it calls the host: asked of a fetch, which is made outside
 * the sandbox, and of a connection, in case a version names the port in it.
 */
export function namesCanvas(tool: string, input: Input, ports: ClosedPorts): boolean {
  const { url, host, port } = input;
  if (tool === NETWORK_TOOL && typeof host === 'string') {
    const named = urlOf(`http://${host}/`);
    return ports.includes(Number(port)) || (!!named && ports.includes(portOf(named)));
  }
  const address = tool === 'WebFetch' && typeof url === 'string' ? urlOf(url) : null;
  return !!address && ports.includes(portOf(address));
}

/** What a yes to a connection lets happen, for the card: it's far more than the one connection that asked. */
export function networkDetail(input: Input): string {
  const host = String(input.host);
  const until = 'on any port, until this run ends';
  const allows = isLocalHost(host)
    ? `This is your own computer. Allow lets every command of this run reach any program running on it, ${until}: your dev server, and also a database or anything else that is open. The canvas stays closed to it.`
    : `Allow lets every command of this run connect to ${host}, ${until}, and send it anything the run can read in your project.`;
  // Whatever else it says is shown as it came.
  const { host: _host, ...more } = input;
  return [host, allows, ...(Object.keys(more).length ? [JSON.stringify(more)] : [])].join('\n\n');
}
