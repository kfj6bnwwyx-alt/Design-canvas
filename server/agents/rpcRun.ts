import type { ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { RunEnd } from '../claude/process.ts';
import { startTool } from '../tools.ts';
import { JsonRpcPeer, type NotificationHandler, type RequestHandler } from './jsonRpc.ts';
import type { AgentRun } from './types.ts';

/** A run asked to stop gets this long before it's made to. */
const KILL_AFTER = 5000;

interface RpcLaunch {
  bin: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

interface RpcHandlers {
  onRequest: RequestHandler;
  onNotification: NotificationHandler;
}

/**
 * One run of an agent that talks JSON-RPC, in a process group of its own, so that stopping it takes what it started with
 * it. It lasts for one request: `drive` says what to ask, and the run is over when that's done.
 */
export function startRpcRun(
  launch: RpcLaunch,
  handlers: RpcHandlers,
  drive: (peer: JsonRpcPeer) => Promise<void>,
  onEnd: (end: RunEnd) => void,
): AgentRun {
  const child = startTool(launch.bin, launch.args, {
    cwd: launch.cwd,
    env: launch.env,
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  // A command that's already gone can't take what's sent; that shows up as its exit.
  child.stdin?.on('error', () => {});
  const peer = new JsonRpcPeer((line) => child.stdin?.write(line), handlers.onRequest, handlers.onNotification);
  createInterface({ input: child.stdout as NodeJS.ReadableStream }).on('line', (line) => peer.take(line));

  let stderr = '';
  child.stderr?.on('data', (c: Buffer) => {
    stderr = (stderr + c.toString()).slice(-2000);
  });

  let ended = false;
  const end = (ok: boolean, detail: string) => {
    if (ended) return;
    ended = true;
    signal(child, 'SIGTERM');
    peer.closed('The run ended.');
    onEnd({ ok, detail, stderr });
  };
  child.on('error', (err) => end(false, err.message));
  child.on('exit', () => end(false, stderr.trim() || 'It stopped before finishing.'));
  drive(peer).then(
    () => end(true, ''),
    (err: Error) => end(false, err.message),
  );

  let killTimer: NodeJS.Timeout | undefined;
  return {
    stop() {
      signal(child, 'SIGTERM');
      clearTimeout(killTimer);
      killTimer = setTimeout(() => signal(child, 'SIGKILL'), KILL_AFTER);
      killTimer.unref();
    },
    kill: () => signal(child, 'SIGTERM'),
  };
}

function signal(child: ChildProcess, name: NodeJS.Signals) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, name);
  } catch {
    // Already gone.
  }
}
