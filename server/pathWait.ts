import http from 'node:http';

/** How long one try waits for the status line, connection included. */
const TRY_TIMEOUT = 2000;

/** Where `localhost` is: a server may listen on only one of the two. */
const HOSTS = ['127.0.0.1', '::1'];

/** The status a GET of `path` on `host` gets, or null when there's none. The rest of the answer is thrown away. */
function statusOf(host: string, port: number, path: string, signal: AbortSignal): Promise<number | null> {
  return new Promise((resolve) => {
    // The address is given apart from the path, so nothing in the path can name another host. No cookies are held and
    // a redirect is an answer like any other, never followed.
    const req = http.request(
      { host, port, path, agent: false, signal, headers: { host: `localhost:${port}` } },
      (res) => {
        resolve(res.statusCode ?? null);
        req.destroy();
      },
    );
    req.once('error', () => resolve(null));
    req.once('close', () => resolve(null));
    req.end();
  });
}

/** Whether this machine's port answers a GET of `path` with a status under 500, within `timeout` ms. */
export async function pathOk(port: number, path: string, signal: AbortSignal, timeout = TRY_TIMEOUT): Promise<boolean> {
  for (const host of HOSTS) {
    const status = await statusOf(host, port, path, AbortSignal.any([signal, AbortSignal.timeout(timeout)]));
    if (status !== null) return status < 500;
  }
  return false;
}
