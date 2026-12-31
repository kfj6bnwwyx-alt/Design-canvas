/** Asking this machine which ports are taken. */
import net from 'node:net';

/** Whether a server of this machine's already holds the port, so that one started there would be refused. */
export const portInUse = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(true));
    probe.listen(port, () => probe.close(() => resolve(false)));
  });
